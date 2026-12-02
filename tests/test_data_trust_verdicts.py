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
bundled samples (karma.mp4: no GPS, no IMU; hero6.mp4: the video clock).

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
        'GPS quality over time: GPS quality over 6:09 of footage: 4 s no fix, 8 s poor, 7 s moderate, the rest good · 2 of 6 laps contain a second below good — the bar under the scrubber shows where\n'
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
        'g-meter: no accelerometer in this recording — lateral g, braking g and grip are unavailable.'),
    'video_clock': (
        'Track: unknown — not in the track database, so the start/finish line could not be placed for you.\n'
        'Timing: video clock (estimated) · 0% of moving fixes rejected — a lap may read up to ~0.15 s off, so treat the absolute times as approximate\n'
        'Video sync: this camera writes no GPS clock of its own, so the telemetry and the picture are already on one clock — there is nothing to convert, and nothing is shifted.\n'
        'GPS quality over time: GPS quality not graded over 24 s — this camera writes no per-sample GPS quality — the GPS5-era stream carries neither a fix type nor a DOP, so there is nothing to grade — the bar under the scrubber shows where\n'
        'g-meter: GPS lateral · GPS-derived longitudinal'),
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
    else:
        paths = [os.path.join(_SAMPLES, "karma.mp4" if state == "no_gps_no_imu" else "hero6.mp4")]
    _SESSIONS[state] = Session.load(paths)
    return _SESSIONS[state]


def _card(session):
    sec = TrustSection()
    sec.refresh(session)
    return sec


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
        # …and what each row DRAWS is its value, verdict run included.
        for (term, value, _c), (_tw, value_w) in zip(sec.card.rows(), sec.card._widgets,
                                                     strict=False):
            assert _drawn(value_w) == value, (state, term, value_w.text())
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
    assert drop["GPS dropout"] is None, drop                             # a count, no verdict
    # A lap contains a second below good: the named seconds now touch a time.
    assert drop["GPS quality over time"] == ("4 s no fix, 8 s poor, 7 s moderate", CAUTION), drop

    one = _tones(_card(_session("one_lap")))
    assert one["Start/finish line"] == ("auto-fitted, not confirmed", CAUTION), one
    assert one["Track"] == ("unknown", NEUTRAL), one

    karma = _tones(_card(_session("no_gps_no_imu")))
    assert karma["Timing"] == ("no GPS fixes survived in this recording", BAD), karma
    assert karma["GPS quality over time"] == ("No GPS fix arrived", BAD), karma
    assert karma["g-meter"] is None, karma

    hero6 = _tones(_card(_session("video_clock")))
    assert hero6["Timing"] == ("video clock (estimated)", CAUTION), hero6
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
    low = dq.TimingQuality(dropped_fraction=0.2)
    assert _tones(_card(_stand_in(timing_quality=low)))["Timing"] == ("GPS9 true clock", CAUTION)
    good = _tones(_card(_stand_in(quality_timeline=_timeline([dq.GOOD] * 30))))
    assert good["GPS quality over time"] == ("GPS quality good", GOOD), good
    poor_lap = _tones(_card(_stand_in(quality_timeline=_timeline([dq.POOR] * 3 + [dq.GOOD] * 27),
                                      lap_quality=lambda lid: dq.POOR)))
    assert poor_lap["GPS quality over time"] == ("3 s poor", CAUTION), poor_lap  # calmer than bad
    fitted = MediaClock(rate=1.0 + 26.73e-6, offset=0.0256)
    for clock, expect in ((fitted, None), (MediaClock(), (
            "the picture↔telemetry map could not be fitted on this recording", CAUTION))):
        row = stats_trust._video_sync(SimpleNamespace(
            media_clock=clock, timing_quality=dq.TimingQuality(), gps_lag_applied_s=None))
        assert (None if row[3] is None else (row[3].words, row[3].tone)) == expect, row
        assert stats_trust.video_sync_row(SimpleNamespace(
            media_clock=clock, timing_quality=dq.TimingQuality(),
            gps_lag_applied_s=None)) == row[:3]              # the public row keeps its shape
    print("test_each_branch_maps_to_its_tone OK")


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
