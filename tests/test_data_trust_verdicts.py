"""DATA TRUST leads with its VERDICTS — presentation only, and provably so.

WHY THIS FILE EXISTS. Stats ▸ DATA TRUST is where the app shows its honesty — whether timing can be
trusted, that video sync was corrected, GPS quality, the two cross-checks that agree — and it was
drawn as a wall of uniformly dim sentences. Every row already OPENS with its verdict in words
("corrected — …", "agree · …"), but nothing let the eye find them. `stats_trust.VERDICT_FIRST`
(a CTO default the owner can reverse) sets those words apart: semibold, in the tone's hue.

The ruling's four guarantees, each a test here:
  1. NOT ONE WORD CHANGES. Each state's card text is pinned to what main printed, character for
     character, and each row's DRAWN text (the label's rich text, as plain text) is its value.
  2. THE TONE COMES FROM THE BRANCH that chose the words, never from parsing the sentence: every
     branch a test can reach maps to the tone stated beside it in `stats_trust` /
     `data_quality.QualityTimeline.verdict`. A row with no verdict draws exactly as before.
  3. COLOUR IS NEVER THE ONLY CUE: the verdict IS the leading words, drawn at a heavier weight; good
     and bad never share words; every hue clears 4.5:1 on the page's surfaces in both palettes.
  4. THE OFF SWITCH IS MAIN: with VERDICT_FIRST False the card grabs pixel-identical to one fed
     main's own (term, value, caveat) rows, which is main's render path.

The pinned strings come from main at the commit this landed on, through the REAL loader on the
deterministic synthetic recordings below (the demo, a dropout session, one lap — whose drift is
the uncertain "cannot be told from zero" form, `tests/test_drift_figure.py` — two laps) and two
bundled samples (karma.mp4: no GPS, and an accelerometer with no gravity or orientation stream;
hero6.mp4: the video clock).

Run: python tests/test_data_trust_verdicts.py   (~30 s; the pixi env's ffmpeg for the video trak)
"""
import dataclasses
import os
import sys
import tempfile
from types import SimpleNamespace

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")
_HERE = os.path.dirname(os.path.abspath(__file__))
_REPO = os.path.dirname(_HERE)
sys.path.insert(0, _REPO)
sys.path.insert(0, _HERE)

import numpy as np  # noqa: E402
from _qtapp import themed_app  # noqa: E402

_APP = themed_app()

from PySide6.QtCore import Qt  # noqa: E402
from PySide6.QtGui import QTextDocument  # noqa: E402

from studio import data_quality as dq  # noqa: E402
from studio import stats_trust, theme  # noqa: E402
from studio.media_clock import MediaClock  # noqa: E402
from studio.stats_common import NO_GMETER_VERDICT  # noqa: E402
from studio.stats_trust import BAD, CAUTION, GOOD, NEUTRAL, TrustSection, _TrustCard  # noqa: E402

_SAMPLES = os.path.join(_REPO, "3rdparty", "gpmf-parser", "samples")

# What main printed for each state, joined by `_TrustCard.text()` ("term: value" per row).
MAIN_TEXT = {
    'demo': (
        'Timing: GPS9 true clock · 0% of fixes inside your laps rejected\n'
        'Video sync: corrected — telemetry is lined up to the frame, in the app and in exports: the GPS ran 0.43 s late and its clock drifted 32 ± 11 ppm (0.02 s across this recording); both are removed\n'
        'GPS quality over time: GPS quality over 12:20 of footage: 8 s poor, 7 s moderate, the rest good — the bar under the scrubber shows where\n'
        'g-meter: IMU lateral · GPS-derived longitudinal\n'
        "IMU↔GPS cross-check: agree · the g-meter's cornering force matches the GPS path's within 15 %\n"
        'Rotation cross-check: agrees · the gyro and the GPS path each count one full turn per lap, within 0.6 % over 14 closed laps, and match through the corners (this check uses the raw GPS clock)'),
    'dropout': (
        'GPS dropout: at 2 of 6 laps — flagged ⚠ and left out of bests, σ, pace, g peaks, braking, coasting and grip envelope\n'
        'Timing: GPS9 true clock · 0% of fixes inside your laps rejected\n'
        'Video sync: corrected — telemetry is lined up to the frame, in the app and in exports: the GPS ran 0.43 s late and its clock drifted 480 ± 80 ppm (0.18 s across this recording); the lag is removed, and 0.06 s of the drift\n'
        'GPS quality over time: GPS quality over 6:09 of footage: 2 dropouts (6 s), 8 s poor, 7 s moderate, the rest good · 2 of 6 laps contain a dropout or a second below good — the bar under the scrubber shows where\n'
        'g-meter: IMU lateral · GPS-derived longitudinal\n'
        "IMU↔GPS cross-check: agree · the g-meter's cornering force matches the GPS path's within 11 %\n"
        'Rotation cross-check: agrees · the gyro and the GPS path each count one full turn per lap, within 0.8 % over 6 closed laps, and match through the corners (this check uses the raw GPS clock)'),
    'one_lap': (
        'Start/finish line: auto-fitted, not confirmed — every lap time and split below is measured from an arbitrary point. Drag it on the map.\n'
        'Track: unknown — not in the track database, so the start/finish line could not be placed for you.\n'
        'Timing: GPS9 true clock · 0% of fixes inside your laps rejected\n'
        'Video sync: corrected — telemetry is lined up to the frame, in the app and in exports: the GPS ran 0.44 s late, which is removed; its clock drift cannot be told from zero over this length (−200 ± 500 ppm), so less than 0.01 s of it is removed\n'
        'GPS quality over time: GPS quality over 2:23 of footage: 8 s poor, 6 s moderate, the rest good — the bar under the scrubber shows where\n'
        'g-meter: IMU lateral · GPS-derived longitudinal\n'
        "IMU↔GPS cross-check: agree · the g-meter's cornering force matches the GPS path's within 12 %\n"
        'Rotation cross-check: agrees · the gyro and the GPS path each count one full turn per lap, within 0.6 % over 1 closed lap, and match through the corners (this check uses the raw GPS clock)'),
    'two_lap': (
        'Start/finish line: auto-fitted, not confirmed — every lap time and split below is measured from an arbitrary point. Drag it on the map.\n'
        'Track: unknown — not in the track database, so the start/finish line could not be placed for you.\n'
        'Timing: GPS9 true clock · 0% of fixes inside your laps rejected\n'
        'Video sync: corrected — telemetry is lined up to the frame, in the app and in exports: the GPS ran 0.43 s late, which is removed; its clock drift cannot be told from zero over this length (0 ± 300 ppm), so less than 0.01 s of it is removed\n'
        'GPS quality over time: GPS quality over 3:08 of footage: 8 s poor, 6 s moderate, the rest good — the bar under the scrubber shows where\n'
        'g-meter: IMU lateral · GPS-derived longitudinal\n'
        "IMU↔GPS cross-check: agree · the g-meter's cornering force matches the GPS path's within 12 %\n"
        'Rotation cross-check: agrees · the gyro and the GPS path each count one full turn per lap, within 0.7 % over 2 closed laps, and match through the corners (this check uses the raw GPS clock)'),
    'no_gps_no_imu': (
        "Timing: no GPS fixes survived in this recording — nothing here can be lap-timed, and no time axis was built from satellite fixes. Check that the camera's GPS was switched on; some models carry no receiver at all.\n"
        'GPS quality over time: No GPS fix arrived in the whole 13 s of this recording — the camera wrote no usable GPS stream — the bar under the scrubber shows where\n'
        # Wave 42: karma.mp4 DOES carry an accelerometer (2,397 ACCL samples, no GRAV/CORI); main
        # said "no accelerometer in this recording" because the loader dropped the IMU with the GPS.
        'g-meter: the accelerometer was not used: it comes without the gravity and orientation streams needed to take gravity out of it, and there is no GPS trace to check it against or to tell its forward from its sideways axis — lateral g, braking g and grip are unavailable.'),
    'video_clock': (
        'Track: unknown — not in the track database, so the start/finish line could not be placed for you.\n'
        'Timing: video clock (estimated) · 0% of moving fixes rejected — a lap may read up to ~0.15 s off, so treat the absolute times as approximate\n'
        'Video sync: this camera writes no GPS clock of its own, so the telemetry and the picture are already on one clock — there is nothing to convert, and nothing is shifted.\n'
        'GPS quality over time: GPS quality not graded over 24 s — this camera writes no per-sample GPS quality — the GPS5-era stream carries neither a fix type nor a DOP, so there is nothing to grade — the bar under the scrubber shows where\n'
        'g-meter: GPS lateral · GPS-derived longitudinal'),
    # The #814 review's recording: 0.6 s holes at the line on laps 2-6, the receiver locked from
    # the first second. The dropout ⚠ fires on 5 laps; every strip second keeps a fix, so the
    # sentence names the ⚠'s holes as their own item, "5 dropouts (3 s)" (cool/gps-quality-sees-
    # holes; the dropout state reads "2 dropouts (6 s)" where it read "4 s no fix": those 4 s lie
    # inside the two holes and are said once; both lap counts say "a dropout or a second below good").
    'holes': (
        'GPS dropout: at 5 of 6 laps — flagged ⚠ and left out of bests, σ, pace, g peaks, braking, coasting and grip envelope\n'
        "Timing: GPS9 true clock · 0% of fixes inside your laps rejected, but GPS dropped out inside 5 of 6 laps, so lap times can't be trusted enough to judge a PB\n"
        'Video sync: corrected — telemetry is lined up to the frame, in the app and in exports: the GPS ran 0.12 s late; that is removed\n'
        'GPS quality over time: GPS quality over 6:09 of footage: 5 dropouts (3 s), the rest good · 5 of 6 laps contain a dropout or a second below good — the bar under the scrubber shows where\n'
        'g-meter: IMU lateral · GPS-derived longitudinal\n'
        "IMU↔GPS cross-check: agree · the g-meter's cornering force matches the GPS path's within 16 %\n"
        'Rotation cross-check: agrees · the gyro and the GPS path each count one full turn per lap, within 0.8 % over 6 closed laps, and match through the corners (this check uses the raw GPS clock)'),
}

_TMP = tempfile.TemporaryDirectory(prefix="trust_verdicts_")
_SESSIONS: dict = {}


def _session(state):
    """The real Session for one pinned state, built once per process."""
    if state in _SESSIONS:
        return _SESSIONS[state]
    from _synthetic import write_dropout_gopro

    from studio.dev import make_demo as md
    from studio.dev import synth_gopro as sg
    from studio.session import Session
    out = os.path.join(_TMP.name, state)
    if state == "demo":
        md.make(out + ".mp4", render=False)
        paths = [out + ".mp4"]
    elif state == "dropout":
        paths, _holes = write_dropout_gopro(out)
    elif state in ("one_lap", "two_lap"):
        # Their own recording number and start clock, so the two never share a fingerprint.
        laps, number, minute = (1, 9201, 40) if state == "one_lap" else (2, 9202, 50)
        saved = (sg.START_UTC, sg.RECORDING_NUMBER)
        try:
            sg.START_UTC = saved[0].replace(hour=11, minute=minute)
            sg.RECORDING_NUMBER = number
            paths = sg.generate(out, laps=laps).paths
        finally:
            sg.START_UTC, sg.RECORDING_NUMBER = saved
    elif state == "holes":
        paths = _write_holes(out, sg)
    else:
        paths = [os.path.join(_SAMPLES, "karma.mp4" if state == "no_gps_no_imu" else "hero6.mp4")]
    _SESSIONS[state] = Session.load(paths)
    return _SESSIONS[state]


def _write_holes(out, sg):
    """Six laps, a 0.6 s GPS hole at the line on laps 2-6, lead-in fixes as clean as the rest."""
    import struct
    gps_rows = sg._gps_rows

    def rows_with_holes(truth, rng, gps_noise):
        media, rows = gps_rows(truth, rng, gps_noise)
        fixed = []
        for r in rows:                       # a receiver already locked when the camera started
            v = list(struct.unpack(">7i2H", r))
            v[7], v[8] = 110, 3
            fixed.append(struct.pack(">7i2H", *v))
        line = truth.times_at(1.0)
        centres = list(line[2:7]) if len(line) > 7 else list(line[1:-1])
        tk = (np.asarray(media) - truth.gps_lag_s) / (1.0 + truth.media_ppm * 1e-6)
        keep = np.ones(len(fixed), bool)
        for c in centres:
            keep &= ~((tk >= c - 0.3) & (tk <= c + 0.3))
        return np.asarray(media)[keep], [r for r, k in zip(fixed, keep, strict=True) if k]

    saved = (sg._gps_rows, sg.START_UTC, sg.RECORDING_NUMBER, sg.SLOW_LAP)
    try:
        sg._gps_rows = rows_with_holes
        sg.START_UTC = sg.START_UTC.replace(hour=9, minute=17)
        sg.RECORDING_NUMBER = 9377
        sg.SLOW_LAP = 99
        return sg.generate(out, seed=3, laps=6, chapters=1, origin=(46.0, -31.0)).paths
    finally:
        sg._gps_rows, sg.START_UTC, sg.RECORDING_NUMBER, sg.SLOW_LAP = saved


def _card(session):
    sec = TrustSection()
    sec.refresh(session)
    return sec


def _painted(value, verdict) -> str:
    """What a row must PAINT: its value, with the verdict's drawn mark (if its tone has one) in
    front of the verdict words — the one thing drawn that is not text."""
    if verdict is None or verdict.tone not in theme.VERDICT_MARK:
        return value
    at = len(verdict.lead)
    # toPlainText() gives the mark's no-break space back as a plain one.
    return value[:at] + theme.VERDICT_MARK[verdict.tone] + " " + value[at:]


def _drawn(label) -> str:
    """What a value label PAINTS, as plain text — its rich text through Qt's own document."""
    doc = QTextDocument()
    if label.textFormat() == Qt.RichText:
        doc.setHtml(label.text())
    else:
        doc.setPlainText(label.text())
    return doc.toPlainText()


def _tones(sec) -> dict:
    """{term: (verdict words, tone) or None} for the rows on a refreshed card."""
    return {t: (v.words, v.tone) if v else None
            for (t, _val, _c), v in zip(sec.card.rows(), sec.card.verdicts(), strict=True)}


# ------------------------------------------------------------------------- 1. not one word
def test_every_state_reads_character_for_character_as_main():
    for state, text in MAIN_TEXT.items():
        sec = _card(_session(state))
        assert sec.card.text() == text, (state, sec.card.text())
        # …and what each row DRAWS is its value, verdict run (and its mark) included, while what it
        # ANNOUNCES is the value alone: the mark is drawn, not text.
        for (term, value, _c), v, (_tw, value_w) in zip(
                sec.card.rows(), sec.card.verdicts(), sec.card._widgets, strict=False):
            assert _drawn(value_w) == _painted(value, v), (state, term, value_w.text())
            assert value_w.accessibleName() in ("", value), (state, term)
        print(f"  {state}: {len(sec.card.rows())} rows identical, "
              f"{sum(v is not None for v in sec.card.verdicts())} with a verdict")
    print("test_every_state_reads_character_for_character_as_main OK")


# ------------------------------------------------------------------------- 2. tone per branch
def _stand_in(**over):
    """The read surface of `TrustSection.refresh`, two valid laps, everything clean unless said."""
    base = dict(valid_lap_ids=lambda: [0, 1], excluded_lap_ids=lambda: [], timing_verified=True,
                track_name="Test Circuit", timing_quality=dq.TimingQuality(), has_gmeter=False,
                quality_timeline=dq.empty_timeline(), lap_quality=lambda lid: None,
                gmeter_cross=lambda: None, dropout_lap_ids=lambda: set())
    base.update(over)
    return SimpleNamespace(**base)


def _timeline(classes):
    cls = np.asarray(classes, np.int8)
    return dq.QualityTimeline(cell_s=1.0, cls=cls, n=np.full(len(cls), 10, np.int32),
                              dropped=np.zeros(len(cls), np.int32), dop=np.ones(len(cls)),
                              reports_quality=True)


def test_each_branch_maps_to_its_tone():
    sync = stats_trust.VIDEO_SYNC_TERM
    demo = _tones(_card(_session("demo")))
    assert demo["Timing"] == ("GPS9 true clock", NEUTRAL), demo          # clean clock: calmer
    assert demo[sync] == ("corrected", NEUTRAL), demo                    # an action, not a grade
    assert demo["GPS quality over time"] == ("8 s poor, 7 s moderate", NEUTRAL), demo  # no lap
    assert demo["g-meter"] is None, demo                                  # a description
    assert demo["IMU↔GPS cross-check"] == ("agree", GOOD), demo
    assert demo["Rotation cross-check"] == ("agrees", GOOD), demo

    drop = _tones(_card(_session("dropout")))
    # A lap contains a second below good: the named seconds now touch a time.
    assert drop["GPS quality over time"] == ("2 dropouts (6 s), 8 s poor, 7 s moderate", CAUTION), drop

    one = _tones(_card(_session("one_lap")))
    assert one["Start/finish line"] == ("auto-fitted, not confirmed", CAUTION), one

    karma = _tones(_card(_session("no_gps_no_imu")))
    assert karma["Timing"] == ("no GPS fixes survived in this recording", BAD), karma
    assert karma["GPS quality over time"] == ("No GPS fix arrived", BAD), karma

    hero6 = _tones(_card(_session("video_clock")))
    assert hero6["Timing"] == ("video clock (estimated)", CAUTION), hero6   # the clock IS it
    assert hero6[sync] is None, hero6                                    # one clock: a description
    assert hero6["GPS quality over time"] is None, hero6                 # not graded: no finding

    # The cross-checks' other branch: the real checks with their verdict flag flipped.
    s = _session("demo")
    real_g, real_r = s.gmeter_cross, s.rotation_cross
    try:
        s.gmeter_cross = lambda: dataclasses.replace(real_g(), ok=False)
        s.rotation_cross = lambda: dataclasses.replace(real_r(), ok=False)
        flipped = _tones(_card(s))
    finally:
        del s.gmeter_cross, s.rotation_cross
    assert flipped["IMU↔GPS cross-check"] == ("DISAGREE", BAD), flipped
    assert flipped["Rotation cross-check"] == ("DISAGREES", BAD), flipped

    # Branches no recording here reaches, on the stand-in.
    good = _tones(_card(_stand_in(quality_timeline=_timeline([dq.GOOD] * 30))))
    assert good["GPS quality over time"] == ("GPS quality good", GOOD), good
    poor_lap = _tones(_card(_stand_in(quality_timeline=_timeline([dq.POOR] * 3 + [dq.GOOD] * 27),
                                      lap_quality=lambda lid: dq.POOR)))
    assert poor_lap["GPS quality over time"] == ("3 s poor", CAUTION), poor_lap  # calmer than bad
    row = stats_trust._video_sync(SimpleNamespace(
        media_clock=MediaClock(), timing_quality=dq.TimingQuality(), gps_lag_applied_s=None))
    assert (row[3].words, row[3].tone) == (
        "the picture↔telemetry map could not be fitted on this recording", CAUTION), row
    assert stats_trust.video_sync_row(SimpleNamespace(
        media_clock=MediaClock(), timing_quality=dq.TimingQuality(),
        gps_lag_applied_s=None)) == row[:3]                  # the public row keeps its shape
    print("test_each_branch_maps_to_its_tone OK")


def test_gps_quality_is_never_green_beside_a_dropout_or_a_degraded_clock():
    """Ruling 1 (#814 review). The strip grades a second good while it holds ANY fix, so 0.6 s
    holes at the line leave it "good" on a session whose laps wear the dropout ⚠ — and green made
    that the loudest row on the card. GOOD needs no dropout lap AND an undegraded clock."""
    # The strip now sees the ⚠'s holes (cool/gps-quality-sees-holes), so the holes recording
    # names them and is CAUTION; the plain branch stays for a strip that cannot see a hole (a
    # stand-in with no `with_holes` layer, or nothing graded), held on the stand-in below.
    holes = _tones(_card(_session("holes")))
    assert holes["GPS quality over time"] == ("5 dropouts (3 s)", CAUTION), holes
    blind = _tones(_card(_stand_in(quality_timeline=_timeline([dq.GOOD] * 30),
                                   lap_quality=lambda lid: dq.GOOD, dropout_lap_ids=lambda: {0})))
    assert blind["GPS quality over time"] is None, blind          # plain: no hue, no weight
    low = dq.TimingQuality(dropped_fraction=0.2)
    good_low = _tones(_card(_stand_in(quality_timeline=_timeline([dq.GOOD] * 30),
                                      timing_quality=low)))
    assert good_low["GPS quality over time"] is None, good_low
    # …and a lap with a HOLE contains a problem: named seconds below good are CAUTION then.
    holed = _tones(_card(_stand_in(
        quality_timeline=_timeline([dq.MODERATE] * 3 + [dq.GOOD] * 27),
        lap_quality=lambda lid: dq.GOOD, dropout_lap_ids=lambda: {0})))
    assert holed["GPS quality over time"] == ("3 s moderate", CAUTION), holed
    print("test_gps_quality_is_never_green_beside_a_dropout_or_a_degraded_clock OK")


def test_degraded_timing_tones_the_reason_not_the_clock():
    """Ruling 2: degraded by the lap vote or the rejected-fix share, the clock is the one thing
    that is fine; the caution goes on the words naming the reason, and the clock is plain."""
    holes = _tones(_card(_session("holes")))
    assert holes["Timing"] == ("GPS dropped out inside 5 of 6 laps", CAUTION), holes
    low = dq.TimingQuality(dropped_fraction=0.2)
    assert _tones(_card(_stand_in(timing_quality=low)))["Timing"] == ("GPS quality low", CAUTION)
    sec = _card(_session("holes"))
    value_w = sec.card.row_widgets("Timing")[1]
    assert value_w.text().startswith("GPS9 true clock · "), value_w.text()  # no weight, no hue
    print("test_degraded_timing_tones_the_reason_not_the_clock OK")


def test_a_flagged_row_is_never_quieter_than_a_clean_one():
    """Ruling 3: every row whose label carries ⚠ leads with a CAUTION or BAD verdict — the ⚠
    count rows with their opening count — on every card built here."""
    assert _tones(_card(_session("dropout")))["GPS dropout"] == ("at 2 of 6 laps", CAUTION)
    assert _tones(_card(_session("holes")))["GPS dropout"] == ("at 5 of 6 laps", CAUTION)
    assert _tones(_card(_session("one_lap")))["Track"] == ("unknown", CAUTION)
    assert _tones(_card(_session("no_gps_no_imu")))["g-meter"] == (
        "the accelerometer was not used", CAUTION)
    # No accelerometer stream at all (a stand-in: every bundled clip carries one).
    assert _tones(_card(_stand_in()))["g-meter"] == (NO_GMETER_VERDICT, CAUTION)
    row = stats_trust._video_sync(SimpleNamespace(
        media_clock=MediaClock(rate=1.0 + 26.73e-6, offset=0.0256),
        timing_quality=dq.TimingQuality(), gps_lag_applied_s=None))
    assert row[2] and (row[3].words, row[3].tone) == (
        "GPS-timestamp lag could not be measured", CAUTION), row
    for state in MAIN_TEXT:
        sec = _card(_session(state))
        for (t, _v, caveat), v in zip(sec.card.rows(), sec.card.verdicts(), strict=True):
            if caveat:
                assert v is not None and v.tone in (CAUTION, BAD), (state, t, v)
    print("test_a_flagged_row_is_never_quieter_than_a_clean_one OK")


def test_a_hedged_agreement_is_not_green():
    """Ruling 6: "agree … (its scale could not be weighed: too little cornering)" is NEUTRAL. The
    demo's real check with too little cornering, its verdict recomputed by the app's own rule. At
    r = 0.75: under `stats_trust.AGREE_MIN_CORR` the row says "loose fit" instead (that branch,
    and r = 0.45, are `tests/test_agree_is_earned.py`'s)."""
    from studio import gmeter
    s = _session("demo")
    real_g = s.gmeter_cross
    hedged = dataclasses.replace(real_g(), lat_rms_gps=0.10, lat_rms_accl=0.30, lat_corr=0.75)
    hedged = dataclasses.replace(hedged, ok=gmeter._verdict(hedged.lat_corr, hedged.lat_rms_accl,
                                                            hedged.lat_rms_gps))
    try:
        s.gmeter_cross = lambda: hedged
        sec = _card(s)
    finally:
        del s.gmeter_cross
    row = next(v for t, v, _c in sec.card.rows() if t == "IMU↔GPS cross-check")
    assert "could not be weighed" in row, row
    assert _tones(sec)["IMU↔GPS cross-check"] == ("agree", NEUTRAL), row
    print("test_a_hedged_agreement_is_not_green OK")


# ------------------------------------------------------------------- 3. never colour alone
def _contrast(fg, bg):
    def lum(h):
        c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        c = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    a, b = sorted((lum(fg), lum(bg)), reverse=True)
    return (a + 0.05) / (b + 0.05)


def test_colour_is_never_the_only_cue():
    words_by_tone: dict = {}
    for state in MAIN_TEXT:
        sec = _card(_session(state))
        for (term, value, _c), v, (_tw, value_w) in zip(sec.card.rows(), sec.card.verdicts(),
                                                        sec.card._widgets, strict=False):
            if v is None:
                continue
            # The verdict is WORDS the row says, where it says them, drawn heavier than the rest.
            assert v.words and value.startswith(v.lead + v.words), (term, v, value)
            assert theme.verdict_html(v.words, v.tone) in value_w.text(), value_w.text()
            assert "font-weight:600" in theme.verdict_html(v.words, v.tone)
            words_by_tone.setdefault(v.tone, set()).add(v.words)
    # Good and bad never share words, so a reader who cannot see the hue reads the difference.
    assert not words_by_tone.get(GOOD, set()) & words_by_tone.get(BAD, set()), words_by_tone
    # A NEUTRAL verdict carries no hue: the primary text, set apart by weight alone.
    assert theme.verdict_colour(NEUTRAL) == theme.C.text
    # Every verdict ink clears WCAG AA on the surfaces the page sits on, in BOTH palettes.
    rows = []
    try:
        for pal in (theme.PALETTE_STANDARD, theme.PALETTE_COLORBLIND):
            theme.set_palette(pal)
            for tone in (GOOD, CAUTION, BAD, NEUTRAL):
                for bg in (theme.C.surface, theme.C.bg, theme.C.canvas):
                    r = _contrast(theme.verdict_colour(tone), bg)
                    rows.append((pal, tone, bg, r))
                    assert r >= 4.5, (pal, tone, theme.verdict_colour(tone), bg, r)
    finally:
        theme.set_palette(theme.PALETTE_STANDARD)
    print("  worst contrast:", min(rows, key=lambda r: r[3]))
    # BETWEEN TONES TOO (ruling 4): in the colour-blind palette caution's hue is 1.07:1 from the
    # neutral text, so a warning must differ from a non-warning by something that is not colour.
    # Read off the drawn run itself, in both palettes: (weight, the mark in front of the words).
    import re
    try:
        for pal in (theme.PALETTE_STANDARD, theme.PALETTE_COLORBLIND):
            theme.set_palette(pal)
            cue = {}
            for tone in (GOOD, CAUTION, BAD, NEUTRAL):
                run = theme.verdict_html("words", tone)
                weight = re.search(r"font-weight:(\d+)", run).group(1)
                cue[tone] = (weight, run[run.index(">") + 1:run.index("words")])
            assert cue[CAUTION][1] and cue[BAD][1], cue          # a warning carries a mark
            for a, b in ((CAUTION, BAD), (CAUTION, GOOD), (CAUTION, NEUTRAL), (BAD, GOOD),
                         (BAD, NEUTRAL)):
                assert cue[a] != cue[b], (pal, a, b, cue)
            # GOOD vs NEUTRAL is the one pair told apart by hue and words only: neither is a
            # warning, and the ruling gives neither a mark (listed in the PR).
    finally:
        theme.set_palette(theme.PALETTE_STANDARD)
    print("test_colour_is_never_the_only_cue OK")


# ------------------------------------------------------------------------- 4. the off switch
def test_off_switch_draws_exactly_what_main_drew():
    sec = _card(_session("one_lap"))     # every tone a recording reaches but bad, and plain rows
    rows = sec.card.rows()
    full = [r + (v,) for r, v in zip(rows, sec.card.verdicts(), strict=True)]

    def grab(card_rows, on):
        saved = stats_trust.VERDICT_FIRST
        stats_trust.VERDICT_FIRST = on
        try:
            card = _TrustCard()
            card.set_rows(card_rows)
            card.resize(472, card.heightForWidth(472) if card.hasHeightForWidth() else 300)
            card.show()
            for _ in range(5):
                _APP.processEvents()
            card.resize(472, card.sizeHint().height())
            for _ in range(5):
                _APP.processEvents()
            img = card.grab().toImage()
            fmts = [v.textFormat() for _t, v in card._widgets]
            card.hide()
            card.deleteLater()
            return img, fmts
        finally:
            stats_trust.VERDICT_FIRST = saved

    main_img, main_fmts = grab(rows, True)      # main's path: no verdicts handed to the card
    off_img, off_fmts = grab(full, False)
    on_img, _ = grab(full, True)
    assert off_fmts == main_fmts and set(off_fmts) == {Qt.AutoText}, off_fmts
    assert off_img == main_img, "VERDICT_FIRST=False must render main's card pixel for pixel"
    assert on_img != main_img, "the switch is on and nothing changed: this test sees nothing"
    print("test_off_switch_draws_exactly_what_main_drew OK")


def _run_all():
    fns = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    for fn in fns:
        fn()
    print(f"\n{len(fns)} data-trust verdict tests passed")


if __name__ == "__main__":
    _run_all()
