"""The surfaces that LEAVE the app must say what the in-app surfaces say (§5.4 + roadmap N13).

The review found the three EXPORTED surfaces exempt from the disclosure rule every in-app one
follows: the share card printed "+4.56 s vs your ideal lap / your best corners and straights" with
no lap count, and the laps.csv trailer printed "Theoretical best,62.869" bare — while the Stats
tile it came from is captioned `theoretical best · 24 laps` and carries a whole sentence saying
what the minimum ran over. The ideal is an ORDER STATISTIC: on the owner's D24 three chapters the
same driving reads 67.917 s over 5 laps and 66.709 s over 65 (corner_model.IdealSample's measured
table). A number that moves with lap count, published without the lap count, invites a comparison
it cannot support — and an exported file has no tooltip to put the caveat in.

THE GOLDEN RULE THIS FILE PINS: the ideal number AND its lap count in the report, the CSV and the
card EQUAL the Session accessors on the same session. Not "look similar" — the assertions compare
the exported TEXT against `session.theoretical_best()` / `session.ideal_sample()` directly, so a
future edit to either side that moves one without the other fails here. The same rule is asserted
for every value `export_data.stats_summary` publishes: each is compared to the accessor the Stats
page reads, because "the report cannot drift from the page" is a claim, and this is its test.

Also here, from the same review section (§7.5, second half): the three writers are ATOMIC. They
were the app's only non-atomic writes, so a writer that raised part-way left a truncated file at
the user's chosen path — which, for an overwrite, meant a good previous export was destroyed by a
failed one.

Bare Sessions via tests/_synthetic (no pacer Laps, no telemetry file); the card's pure layer needs
no QApplication (its Qt render + the sublabel WIDTH are pinned in test_share_card.py). One test
builds the Stats page (offscreen) to hold the report's PACE group to the page's in one state.
Run:  python tests/test_export_disclosures.py
"""
import csv
import dataclasses
import io
import os
import sys
import tempfile
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_export_data import PNG_1PX, make_session, make_stitched_session  # noqa: E402

from studio import data_quality, export_data, share_card  # noqa: E402
from studio import stats as stats_service  # noqa: E402
from studio._signal import DASH, fmt_hms, fmt_time, printed_gap_ms  # noqa: E402


def _write_report(session, **kw):
    """Write a report to a temp path and return its text (the writer is the unit under test)."""
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "report.html")
        export_data.write_report_html(path, session, source_label="GX0X0060", **kw)
        with open(path, encoding="utf-8") as f:
            return f.read()


def _trailer(session):
    """The laps.csv summary trailer as written, keyed by label."""
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "laps.csv")
        export_data.write_laps_csv(path, session)
        with open(path, newline="", encoding="utf-8") as f:
            rows = list(csv.reader(f))
    marker = export_data.SUMMARY_MARKER
    return {r[0].split(": ", 1)[1]: r for r in rows if r and r[0].startswith(f"{marker}: ")}


# --------------------------------------------------------------- the golden rule, per surface
def test_csv_trailer_states_the_ideals_sample():
    """The trailer's theoretical row equals the accessors — value, count and sentence."""
    s = make_stitched_session()
    smp = s.ideal_sample()
    assert smp is not None and smp.laps == 3, smp
    row = _trailer(s)["Theoretical best"]
    # column 0/1 UNCHANGED (the #212-F4 machine contract), 2/3 are the appended disclosure.
    assert row[0] == f"{export_data.SUMMARY_MARKER}: Theoretical best"
    assert row[1] == f"{s.theoretical_best():.3f}", row
    assert row[2] == str(smp.laps), row
    assert row[3] == smp.sentence(), row
    assert str(smp.laps) in row[3] and str(smp.donors) in row[3], row[3]
    # "Best rolling" states no sample, because the app's own tile states none for it either —
    # inventing one here would be the export claiming a disclosure the app does not make.
    rolling = _trailer(s)["Best rolling"]
    assert rolling[2] == "" and rolling[3] == "", rolling
    print(f"test_csv_trailer_states_the_ideals_sample OK ({row[1]} s over {row[2]} laps)")


def test_csv_trailer_stays_ascii():
    """laps.csv is the MACHINE-readable file and has been pure ASCII its whole life; the
    disclosure must not be what breaks that. The caption's separator is a middle dot, so the
    trailer carries the ASCII `sentence()` and the bare `over_laps` integer instead — the two
    HUMAN surfaces (report, clipboard) print the caption verbatim (asserted below).

    EVERY ROW THE TRAILER CAN CARRY, not only the ideal's. This test used to write the stitched
    session exactly as it comes — a named track, a clean clock, every corner matched, no break — so
    the trailer it checked held the two summary rows and nothing else. The quality key, the
    `corners_interpolated` legend (C5) and the break-in-series row were never written here, and the
    C5 legend shipped with an em dash in it. That row is not a corner case: on every recording
    present on the owner's machine (Sandown 3h 2026, SD_19_09_26, MK_18_09_26) at least one lap
    has an interpolated corner, so every laps.csv they export carried the dash. So the session is
    driven into each state that adds a row, and the test first asserts the rows are THERE — an
    ASCII check over rows that were never written passes by construction."""
    s = make_stitched_session()
    s.track_name = None                                  # provisional timing -> [p]
    s._timing_quality = data_quality.TimingQuality(      # media clock + low GPS -> [e] and [u]
        clock=data_quality.MEDIA_CLOCK_FALLBACK, dropped_fraction=0.12)
    s.skipped_chapters = ["GX020001.MP4"]                # [b] and the break-in-series row
    real = s.corners.lap_corner_resolved
    s.corners.lap_corner_resolved = lambda lap: [          # one interpolated cell -> the C5 legend
        ok and not (lap == 0 and k == 0) for k, ok in enumerate(real(lap))]
    try:
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "laps.csv")
            export_data.write_laps_csv(path, s)
            raw = open(path, "rb").read()
    finally:
        s.corners.lap_corner_resolved = real
    text = raw.decode("utf-8")
    marker = export_data.SUMMARY_MARKER
    labels = {line.split(",", 1)[0] for line in text.splitlines()
              if line.startswith(f"{marker}: ")}
    want = {f"{marker}: {label}" for label in (
        "Theoretical best", "Best rolling", "quality [p]", "quality [e]", "quality [b]",
        "quality [u]", export_data.INTERPOLATED_COLUMN, "break in series",
        export_data.DIST_COLUMN)}
    assert want <= labels, f"the trailer never wrote {sorted(want - labels)} — nothing to check"
    bad = [(line.split(",", 1)[0], sorted({ch for ch in line if ord(ch) > 127}))
           for line in text.splitlines() if any(ord(ch) > 127 for ch in line)]
    assert not bad, f"laps.csv is no longer pure ASCII — row: non-ASCII characters {bad}"
    raw.decode("ascii")  # and the whole file, header and lap rows included
    print(f"test_csv_trailer_stays_ascii OK ({len(raw)} bytes, ascii, {len(labels)} trailer rows)")


def test_report_prints_the_ideal_with_its_caption_and_sentence():
    """The HTML report's IDEAL LAP group equals the accessors and the Stats tile's own strings.

    (Note for the record: the review's §5.4 says the report "prints Theoretical best bare". On
    `main` it printed the ideal NOWHERE AT ALL — the page was meta + laps table + snapshots. N13
    is what puts it there, and it arrives with the disclosure attached rather than needing one
    retrofitted.)"""
    s = make_stitched_session()
    smp = s.ideal_sample()
    doc = _write_report(s)
    root = ET.fromstring(doc)
    text = "".join(root.itertext())
    assert smp.caption() in text, "report lost the tile's caption"
    assert smp.sentence() in text, "report lost the sample sentence"
    assert fmt_time(s.ideal_total()) in text, "report lost the ideal value"
    # The caption and the value are the SAME ROW — a caption floating beside some other number
    # would satisfy two substring checks and disclose nothing.
    rows = [(tr.findtext("th"), tr.findtext("td")) for tr in root.findall(".//table/tr")]
    assert (smp.caption(), fmt_time(s.ideal_total())) in rows, rows
    print(f"test_report_prints_the_ideal_with_its_caption_and_sentence OK ({smp.caption()})")


def test_card_carries_the_lap_count_next_to_the_gap():
    """The share card's Δ-to-ideal sublabel names the sample, off the same accessor.

    The gap and the count are read under ONE gate in `card_data`, so a card can never show the
    number without the disclosure: withhold the gap (one donor won every segment) and both go."""
    s = make_stitched_session()
    smp = s.ideal_sample()
    data = share_card.card_data(s, unit="kmh")
    assert data.delta_to_ideal_s is not None
    assert data.ideal_laps == smp.laps, (data.ideal_laps, smp.laps)
    sub = share_card.ideal_sublabel(data.ideal_laps)
    assert f"over {smp.laps} laps" in sub, sub
    assert "not a single drivable lap" in sub, sub

    # The degenerate session (one lap wins every segment): no gap, and therefore no count either.
    degenerate = share_card.card_data(make_session(), unit="kmh")
    assert degenerate.delta_to_ideal_s is None and degenerate.ideal_laps is None, degenerate
    print(f"test_card_carries_the_lap_count_next_to_the_gap OK ({sub!r})")


def test_every_exported_ideal_agrees_with_every_other():
    """ONE session, all four surfaces, one number and one count. This is the regression the
    review's own lane ran by scraping; here it is permanent."""
    s = make_stitched_session()
    ideal, laps = s.theoretical_best(), s.ideal_sample().laps

    csv_row = _trailer(s)["Theoretical best"]
    report = _write_report(s)
    clip = export_data.stats_summary_text(s, None)
    card = share_card.card_data(s, unit="kmh")

    assert csv_row[1] == f"{ideal:.3f}"
    assert csv_row[2] == str(laps), csv_row
    assert fmt_time(ideal) in report and f"· {laps} laps" in report
    assert fmt_time(ideal) in clip and f"· {laps} laps" in clip
    assert card.ideal_laps == laps
    # ...and the card's own gap is best − ideal, off the same two accessors — as the difference of
    # the two PRINTED times (`printed_gap_ms`, cool/one-gap-to-the-ideal), so it is exact.
    gap = printed_gap_ms(float(s.lap_time(s.best_lap_id())), float(ideal)) / 1000
    assert card.delta_to_ideal_s == gap, (card.delta_to_ideal_s, gap)
    print(f"test_every_exported_ideal_agrees_with_every_other OK "
          f"({fmt_time(ideal)} over {laps} laps on 4 surfaces)")


# ------------------------------------------------------------------ the stats summary (N13)
def test_stats_summary_values_equal_the_session_accessors():
    """Every published value is recomputed here from the accessor the Stats page reads. A second
    implementation inside stats_summary would fail this the first time it rounded differently."""
    s = make_stitched_session()
    st = s.stats
    sections = {sec.title: dict(sec.rows) for sec in export_data.stats_summary(s)}

    tot = st.totals()
    session = sections["SESSION"]
    assert session[stats_service.DURATION_CAPTION] == fmt_hms(tot.duration_s)
    assert session["moving"] == fmt_hms(tot.moving_s)
    assert session["laps"].startswith(f"{len(s.valid_lap_ids())} valid"), session["laps"]

    pace = st.pace()
    p = sections["PACE"]
    assert p["best lap"] == fmt_time(pace.best)
    assert p[f"median lap · {pace.n} clean laps"] == fmt_time(pace.median)
    assert p["best rolling"] == fmt_time(s.best_rolling_lap())
    assert p["race pace · best 3-lap mean"] == fmt_time(st.race_pace())
    assert p["σ lap"] == f"{pace.sigma:.2f} s"
    # cool/middle-half: the σ tile's second reading travels with it, in the page's own words.
    # Absent below the five-lap floor, as the tile's line is (never a bare dash row): this session
    # has 3 clean laps. With a width, the row sits right under σ in the page's own words.
    assert pace.middle_half is None and "middle half · span" not in p, p
    st.pace = lambda: dataclasses.replace(pace, middle_half=0.594)
    rows = next(sec.rows for sec in export_data.stats_summary(s) if sec.title == "PACE")
    labels = [k for k, _v in rows]
    assert labels[labels.index("σ lap") + 1] == "middle half · span", labels
    assert dict(rows)["middle half · span"] == "0.59 s"
    del st.pace
    pace = st.pace()
    assert p["consistency · σ/median"] == f"{st.pace_cov():.1f} %"
    count, n = st.laps_within_pct(1.0)
    assert p["within 1% of best"] == f"{count} / {n}"

    ideal = sections["IDEAL LAP"]
    assert ideal[s.ideal_sample().caption()] == fmt_time(s.ideal_total())
    print(f"test_stats_summary_values_equal_the_session_accessors OK "
          f"({sum(len(v) for v in sections.values())} values across {len(sections)} groups)")


def test_absent_signals_are_groups_and_dashes_never_zeros():
    """None-not-zero, all the way out to the exported document.

    A group whose SIGNAL is absent vanishes (the page hides DRIVING without a g-meter); an
    individual absent value inside a shown group reads as the em-dash, because there the dash is
    the information. Neither ever becomes a 0."""
    with_g = {sec.title for sec in export_data.stats_summary(make_stitched_session())}
    # make_stitched_session has no g signal (gmeter._empty), so no DRIVING group at all.
    assert "DRIVING" not in with_g, with_g
    assert {"SESSION", "PACE", "IDEAL LAP", "SPEED · G"} <= with_g, with_g
    # ...and the g tiles inside SPEED · G dash rather than printing 0.00 g.
    speed = dict(next(sec for sec in export_data.stats_summary(make_stitched_session())
                      if sec.title == "SPEED · G").rows)
    assert speed["peak lateral g"] == "" and speed["peak braking g"] == "", speed
    # The renderers turn that "" into the app's em-dash, in both of them.
    doc = _write_report(make_stitched_session())
    assert f"<td>{DASH}</td>" in doc, "report printed something other than the em-dash"
    assert "0.00 g" not in doc, "report invented a zero for an absent signal"
    clip = export_data.stats_summary_text(make_stitched_session(), None)
    assert f"peak lateral g {DASH}" in " ".join(clip.split()), clip
    assert "0.00 g" not in clip, clip

    # A session WITH a g signal does publish the group — so the check above is not vacuous.
    assert "DRIVING" in {sec.title for sec in export_data.stats_summary(make_session())}
    print("test_absent_signals_are_groups_and_dashes_never_zeros OK")


def test_driving_group_states_the_coasting_instrument():
    """A coasting figure that leaves the app carries the three settings that produced it.

    Two of the DRIVING group's five rows are coasting numbers, and the window, the minimum
    duration and the band behind them move the answer by more than 6x on one recording — the
    reason this channel had to be re-measured at all. So the group's note is
    `driving.coast_instrument`, verbatim, and it reaches both renderers (an exported table has no
    tooltip to hide the caveat in). Compared against the accessor, not spelled out here, so a
    change to the instrument cannot leave the disclosure behind.

    LOOK-2 put the BRAKING-TIME sentence (`driving.brake_time_instrument`) in front of it: the
    braking row is the time at or past the threshold inside each event, not the event's span, and
    the row's caption is the Stats tile's own (`stats.BRAKE_TILE_CAPTION`)."""
    s = make_session()
    want = s.driving.coast_instrument()
    brake = s.driving.brake_time_instrument()
    assert want and brake, "the fixture must have a g signal (the DRIVING group is hidden without one)"
    sec = next(x for x in export_data.stats_summary(s) if x.title == "DRIVING")
    assert sec.note == f"{brake} {want}", sec.note
    assert dict(sec.rows).keys() >= {stats_service.BRAKE_TILE_CAPTION, "brake events / lap"}, sec.rows
    for token in ("0.50 s", "0.25 s", "0.03 g"):   # window, minimum duration, band floor
        assert token in sec.note, sec.note
    # Read the report as TEXT, not as markup. The note reaches the page through `esc()`, so the
    # apostrophes in "session's" / "detector's" are written as &#x27; and a raw substring test
    # against the document fails on a report that in fact carries the sentence in full. Parsing it
    # back is the pattern the rest of this file already uses (see the sample-sentence test above).
    report_text = "".join(ET.fromstring(_write_report(s)).itertext())
    assert want in report_text, "the HTML report dropped the coasting instrument"
    assert want in export_data.stats_summary_text(s, None), "the clipboard summary dropped it"
    print("test_driving_group_states_the_coasting_instrument OK")


def test_degenerate_ideal_is_withheld_from_every_surface_together():
    """One lap winning every segment makes the "ideal" that lap. The CSV already withheld the row;
    the report group, the clipboard block and the card's gap withhold with it — a surface that
    published it alone would print a bare duplicate of the best-lap readout."""
    s = make_session()
    assert s.ideal_donor_lap_id() is not None, "fixture must be the degenerate case"
    assert "Theoretical best" not in _trailer(s)
    assert "IDEAL LAP" not in {sec.title for sec in export_data.stats_summary(s)}
    # The caption the IDEAL LAP tile and these two surfaces print (`IdealSample.caption`).
    assert "ideal lap ·" not in _write_report(s)
    assert "ideal lap ·" not in export_data.stats_summary_text(s, None)
    assert share_card.card_data(s, unit="kmh").delta_to_ideal_s is None
    print("test_degenerate_ideal_is_withheld_from_every_surface_together OK")


def test_the_clipboard_summary_states_the_timing_too():
    """THE LEAST HOVERABLE SURFACE CARRIES THE LOUDEST CAVEAT (F1).

    The clipboard block lands in a chat as raw text — no page, no tooltip, nothing to hover. On a
    recording whose track is unrecognised (`timing_verified` False, the state any unknown circuit
    loads in) the app DISABLES the share-card action outright and the report prints "PROVISIONAL",
    while this text published a best lap, a median and `theoretical best · N laps` with no
    qualifier anywhere in it. It now prints the SAME `_timing_meta` string the report row does.

    Disclosure, not refusal: the action stays enabled, matching the report's own choice."""
    s = make_stitched_session()
    good = export_data.stats_summary_text(s, None)
    assert "Timing: verified start line" in good, good[:200]

    s.track_name = None
    assert not s.timing_verified
    text = export_data.stats_summary_text(s, None)
    assert "PROVISIONAL" in text and "arbitrary point" in text, text[:400]
    # ...and it says exactly what the report's Timing row says — one string, two renderings.
    assert export_data._timing_meta(s) in text
    assert export_data._timing_meta(s) in _write_report(s)
    # The numbers are still published (disclosure, not refusal).
    assert s.ideal_sample().caption() in text
    print("test_the_clipboard_summary_states_the_timing_too OK")


def test_pace_group_follows_the_pages_gate_not_the_pace_summarys():
    """F3: the page shows PACE whenever there are VALID laps and dashes the tiles inside it; it
    also sets `best rolling` OUTSIDE the pace branch, because a start-anywhere loop is not a pace
    statistic.

    Gating the exported group on `pace is not None` diverged on a real state: `pace` runs over the
    CONSISTENCY laps (valid ∧ dropout-free), so a session whose every lap carries a GPS dropout has
    valid laps and no pace summary — the page rendered PACE with dashes and a real `best rolling`,
    the export dropped the whole group and the rolling number with it.

    SINCE cool/enough-laps-or-say-why (review P2-1) the best rolling loop dashes in this state too:
    `Bests.best_candidate_ids` falls back to the ⚠ laps when none is clean, so it printed a loop
    built from laps the group had just said it cannot trust (0:44.883 under "PACE · needs 1 clean
    lap" on an every-lap-⚠ recording). What this test protects stands: the GROUP follows the
    page's gate and is exported, every row present and dashed (never vanished, never a faked 0),
    and the reason travels with it — the group's note, the page's heading and tooltips. The page
    and the report are compared in this state below."""
    s = make_stitched_session()
    rolling = s.best_rolling_lap()
    assert rolling is not None, "fixture must have a rolling target to lose"

    # The divergent state: valid laps, no consistency laps ⇒ no pace summary.
    s.consistency_lap_ids = lambda: []
    s.stats.invalidate()
    assert s.stats.pace() is None and s.valid_lap_ids()

    groups = {sec.title: sec for sec in export_data.stats_summary(s)}
    assert "PACE" in groups, "the export dropped a group the page still renders"
    pace = dict(groups["PACE"].rows)
    assert "best rolling" in pace, pace
    # EVERY row dashes rather than vanishing or faking a number. "within 1% of best" is the one
    # that catches a careless fix: `stats.within_pct_of_best` returns 0 (not None) for an empty
    # input, so reading it unconditionally puts "0 / 0" in a report whose page shows an em-dash —
    # a zero manufactured from no laps. Best rolling included, under the group's reason.
    assert all(v == "" for v in pace.values()), pace
    want_note = "PACE needs 1 clean lap; this session has 0."
    assert groups["PACE"].note == want_note, groups["PACE"].note
    # Both renderings carry the group, its rows and its reason.
    report, text = _write_report(s), export_data.stats_summary_text(s, None)
    assert "best rolling" in report and want_note in report
    assert "best rolling" in text and want_note in text and fmt_time(rolling) not in text

    # THE PAGE IN THE SAME STATE: the group shown, every tile a dash, the reason on its heading, and
    # the report's rows the page's captions — one gate, two surfaces.
    from _qtapp import themed_app

    from studio.stats_panel import StatsView
    themed_app()
    v = StatsView(s)
    try:
        assert v._pace_section.isVisibleTo(v) and v._pace_section.text() == (
            "PACE · needs 1 clean lap"), v._pace_section.text()
        tiles = (v.t_best, v.t_median, v.t_race_pace, v.t_rolling, v.t_sigma, v.t_trend)
        page = {t.caption.text(): t.value.text() for t in tiles}
        tip = v.t_rolling.toolTip()
    finally:
        v.close()
    assert all(val == DASH for val in page.values()), page
    assert set(page) <= set(pace), (page, pace)          # each tile's caption is a report row
    assert "Best rolling needs 1 clean lap; this session has 0." in tip, tip
    print("test_pace_group_follows_the_pages_gate_not_the_pace_summarys OK "
          "(group kept, every row dashed with its reason; page == report)")


def test_report_states_what_the_timing_is_worth():
    """The exported page carries the trust verdict the app gates on. It used to state lap times
    with no qualifier anywhere on it, while the same session's card was greyed out entirely."""
    s = make_stitched_session()
    assert s.timing_verified, "fixture must start verified (it carries a track name)"
    assert "verified start line" in _write_report(s)

    # PROVISIONAL is the REAL condition, not a patched flag: `timing_verified` is a property that
    # reads False when the track is unknown and the line was never user-confirmed — the state a
    # recording on an unrecognised circuit loads in.
    s.track_name = None
    assert not s.timing_verified
    doc = _write_report(s)
    assert "PROVISIONAL" in doc and "arbitrary point" in doc, doc[:2000]
    print("test_report_states_what_the_timing_is_worth OK")


def test_the_exported_timing_names_the_clock_state_in_the_chips_word():
    """The report's Timing row and the clipboard's `Timing:` line name a degraded clock with the
    lap panel's own chip word: ESTIMATED, GPS LOW or NO GPS.

    They used to prefix EVERY degraded state with "ESTIMATED —". On a true-clock recording whose
    only concern is rejected fixes that is the overclaim the chip itself was corrected for (M3: the
    word "estimated" is reserved for the media-clock fallback), and on a recording with no GPS at
    all it read "ESTIMATED — No GPS fixes survived", beside a chip saying NO GPS (#333) and a
    burned-in overlay stamp saying GPS LOW for the other state. One session, three exports, two
    vocabularies.

    The words are spelled out here, not read from the code under test, so a test comparing a
    constant with itself cannot pass it. They are the chip's words (`_refresh_quality_badge`,
    pinned literally by tests/test_quality_chip_trust.py) and the burned stamp's."""
    cases = (
        ("media clock", data_quality.TimingQuality(clock=data_quality.MEDIA_CLOCK_FALLBACK),
         "ESTIMATED"),
        ("true clock, 12 % rejected", data_quality.TimingQuality(dropped_fraction=0.12),
         "GPS LOW"),
        ("no GPS trace", data_quality.TimingQuality(clock=data_quality.NO_GPS_TRACE), "NO GPS"),
        ("media clock and 12 % rejected",
         data_quality.TimingQuality(clock=data_quality.MEDIA_CLOCK_FALLBACK,
                                    dropped_fraction=0.12), "ESTIMATED"),
    )
    wrong = []
    for name, quality, word in cases:
        s = make_stitched_session()
        s._timing_quality = quality
        meta = export_data._timing_meta(s)
        text = export_data.stats_summary_text(s, None)
        doc = _write_report(s)
        if f"{word} — " not in meta:
            wrong.append(f"{name}: the Timing line does not say {word!r}: {meta!r}")
        if word != "ESTIMATED" and "ESTIMATED" in meta:
            wrong.append(f"{name}: a {word} clock is called ESTIMATED: {meta!r}")
        if f"Timing: {meta}" not in text or meta not in doc:
            wrong.append(f"{name}: the clipboard and the report do not both carry {meta!r}")
    assert not wrong, "\n".join(wrong)
    print("test_the_exported_timing_names_the_clock_state_in_the_chips_word OK")


def test_clipboard_text_is_plain_and_complete():
    """The "Copy stats summary" payload: every group, every row, the disclosure, no markup."""
    s = make_stitched_session()
    text = export_data.stats_summary_text(s, None, title="GX0X0060")
    assert "<" not in text and ">" not in text, "the clipboard payload must be plain text"
    assert text.startswith("Pacer Studio"), text[:80]
    assert "GX0X0060" in text and (s.track_name or "") in text
    for sec in export_data.stats_summary(s):
        assert sec.title in text
        for label, _value in sec.rows:
            assert label in text, label
    assert s.ideal_sample().sentence() in text
    print(f"test_clipboard_text_is_plain_and_complete OK ({len(text)} chars)")


# ------------------------------------------------------------------- atomic writes (§7.5)
class _FailingHandle:
    """A text handle that passes `allow` writes through, then raises OSError — the ENOSPC shape.

    THE FAILURE HAS TO HAPPEN INSIDE THE WRITE, and getting that wrong is how this guard was
    vacuous on its first draft: poisoning the writer's DATA source (`laps_table`) raises before the
    file is ever opened, so a deliberately non-atomic writer passed the test. Everything §7.5 is
    about — a disk filling up, a network volume going away, a handle dying mid-document — happens
    after the target has been opened, which is the exact instant a plain `open(path, "w")` has
    already truncated the user's previous export."""

    def __init__(self, f, allow: int):
        self._f = f
        self._left = allow

    def write(self, s):
        if self._left <= 0:
            raise OSError("simulated ENOSPC")
        self._left -= 1
        return self._f.write(s)

    def __getattr__(self, name):
        return getattr(self._f, name)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return self._f.__exit__(*exc)


def _failing_fdopen(allow: int):
    """A drop-in `os.fdopen` whose handles die after `allow` chunks.

    `os.fdopen`, not `builtins.open`, because `export_data.write_file` creates its temp with
    `_jsonstore.open_unique` (a unique name, so an export can never clobber a user's own
    `<file>.tmp` in the folder they picked) and adopts the returned descriptor. Patching `open` stopped
    intercepting anything the moment that changed — and the test said so, which is the point of
    driving the failure through the real code path rather than a stub."""
    real = os.fdopen

    def opener(fd, mode="r", *a, **kw):
        f = real(fd, mode, *a, **kw)
        return _FailingHandle(f, allow) if "w" in mode else f

    return opener


def _assert_atomic(name, write, allow):
    """Drive `write` once for real, then again with the handle dying after `allow` chunks; the
    file on disk must still be the FIRST (good) export, and nothing may be left beside it."""
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, name)
        write(path)
        good = open(path, "rb").read()
        assert good, name

        real_fdopen = os.fdopen
        os.fdopen = _failing_fdopen(allow)
        try:
            write(path)
            raise AssertionError(f"{name}: the failing handle did not surface as an error")
        except OSError:
            pass
        finally:
            os.fdopen = real_fdopen

        assert open(path, "rb").read() == good, f"{name}: a failed write damaged the good file"
        assert os.listdir(tmp) == [name], f"{name}: left {os.listdir(tmp)} behind"


def test_a_users_own_tmp_file_beside_the_target_survives(fixture=None):
    """F5: the temp is `mkstemp`-unique, so an export cannot destroy a user file that happens to
    be named after the predictable temp the four app-support stores use.

    Those stores write inside a directory the app owns, where `<file>.tmp` can only collide with
    itself. These writers go wherever a save dialog pointed — so a fixed name would open, TRUNCATE
    and then delete a user's `laps.csv.tmp`."""
    s = fixture or make_stitched_session()
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "laps.csv")
        decoy = path + ".tmp"
        with open(decoy, "w", encoding="utf-8") as f:
            f.write("the user's own file, not ours\n")
        export_data.write_laps_csv(path, s)
        assert os.path.exists(decoy), "the export destroyed a user file beside the target"
        assert open(decoy, encoding="utf-8").read() == "the user's own file, not ours\n"
        assert sorted(os.listdir(tmp)) == ["laps.csv", "laps.csv.tmp"], os.listdir(tmp)
    print("test_a_users_own_tmp_file_beside_the_target_survives OK")


def test_writers_are_atomic_and_leave_no_partial_file():
    """A writer that fails part-way must leave the PREVIOUS file untouched and nothing beside it.

    These three were the app's only non-atomic writes. Straight to the user's chosen path meant an
    export over a good previous one destroyed it the instant anything raised — `open(path, "w")`
    truncates before the first byte is written — and a first-time export left a partial document
    that looked finished. Every writer now builds its document in memory and hands the file ONE
    `write` (wave 45, `_jsonstore.write_bytes`), so the failure lands at chunk 0 for all three —
    still inside the write, after the target's temp is open (a failure part-way through that one
    write: test_a_failed_write_loses_nothing)."""
    s = make_stitched_session()
    _assert_atomic("laps.csv", lambda p: export_data.write_laps_csv(p, s), allow=0)
    _assert_atomic("channels.csv", lambda p: export_data.write_channels_csv(p, s, 0), allow=0)
    _assert_atomic("report.html",
                   lambda p: export_data.write_report_html(p, s, images=[("m", PNG_1PX)]), allow=0)
    print("test_writers_are_atomic_and_leave_no_partial_file OK (all three writers)")


# ============================================ the QUALITY-MARKER VOCABULARY on the exports
# `studio/data_quality.py` carries the per-marker decision (which Analysis Function codes pacer
# adopts, which it refuses, and why the letters stop at the app's edge). These pin the half that
# reaches a file: the column, the key that decodes it, and the disclosure that was MISSING.
def _csv_rows(session):
    """(header, lap rows, trailer rows) of a written laps.csv."""
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "laps.csv")
        export_data.write_laps_csv(path, session)
        with open(path, newline="", encoding="utf-8") as f:
            rows = list(csv.reader(f))
    blank = rows.index([])
    return rows[0], rows[1:blank], rows[blank + 2:]


def test_csv_gained_a_quality_column_and_flag_is_byte_identical():
    """`quality` is APPENDED; `flag` keeps its old vocabulary exactly.

    A consumer testing `flag == DROPOUT_FLAG` is the reader this ordering protects, and the column
    goes at the END because everything past index 4 is already variable in number (splits, corner
    pairs) — so anything reading that far reads by header name and appending breaks nothing. C5's
    `corners_interpolated` was appended after it on exactly that reasoning, which is why this
    asserts `quality`'s POSITION relative to the base columns rather than that it is last."""
    s = make_session()
    header, laps, _trail = _csv_rows(s)
    assert header[:5] == ["lap", "time_s", "dist_m", "entry_kmh", "flag"], header[:5]
    assert header[-2:] == ["quality", export_data.INTERPOLATED_COLUMN], header
    flag_i, qual_i = header.index("flag"), header.index("quality")
    flags = {r[flag_i] for r in laps}
    assert flags <= {"", export_data.DROPOUT_FLAG}, f"flag's vocabulary changed: {flags}"
    # lap 2 is the dropout lap in make_session: it is the one [u] row, and flag still says so.
    marked = [r for r in laps if r[qual_i]]
    assert len(marked) == 1 and marked[0][qual_i] == "[u]", [r[qual_i] for r in laps]
    assert marked[0][flag_i] == export_data.DROPOUT_FLAG
    print(f"test_csv_gained_a_quality_column_and_flag_is_byte_identical OK "
          f"({len(header)} columns, 1 marked row)")


def test_a_provisional_session_is_marked_on_every_csv_row():
    """THE GAP THIS VOCABULARY EXISTS FOR. laps.csv's only marker was the GPS dropout, so a file
    exported from a session whose start/finish line was auto-fitted and never confirmed — every
    time measured from an arbitrary point — carried a blank flag on every row and said nothing
    about it anywhere. The app greys the share card out entirely on that same flag."""
    s = make_session()
    assert s.timing_verified, "fixture must start verified (it carries a track name)"
    s.track_name = None   # the REAL condition, not a patched flag (timing_verified is a property)
    assert not s.timing_verified
    header, laps, trailer = _csv_rows(s)
    qual_i = header.index("quality")
    assert all("[p]" in r[qual_i] for r in laps), [r[qual_i] for r in laps]
    assert laps[2][qual_i] == "[p] [u]", laps[2][qual_i]   # the dropout lap carries both
    # …and the key decodes it, in the same file.
    key = {r[0]: r[3] for r in trailer if r[0].startswith("summary: quality ")}
    assert "summary: quality [p]" in key, sorted(key)
    assert "auto-fitted and not confirmed" in key["summary: quality [p]"]
    print("test_a_provisional_session_is_marked_on_every_csv_row OK")


def test_every_code_a_file_emits_is_decoded_by_its_key_in_both_writers():
    """A code with no key is the failure the convention exists to prevent. Asserted as a SET
    equality in both directions and on both writers: no code without a key, no key without a code."""
    from studio import data_quality
    s = make_session()
    s.track_name = None                      # provisional; lap 2 already carries the dropout
    header, laps, trailer = _csv_rows(s)
    qual_i = header.index("quality")
    emitted = {m for r in laps for m in r[qual_i].split()}
    keyed = {r[0].removeprefix("summary: quality ")
             for r in trailer if r[0].startswith("summary: quality ")}
    assert emitted == keyed, f"csv: emitted {sorted(emitted)} vs keyed {sorted(keyed)}"

    doc = _write_report(s)
    text = "".join(ET.fromstring(doc).itertext())
    for code in emitted:
        assert data_quality.MARK_MEANING[code] in text, f"report key lost {code}"
    print(f"test_every_code_a_file_emits_is_decoded_by_its_key_in_both_writers OK "
          f"({sorted(emitted)})")


def test_a_clean_session_gains_no_key_to_read_past():
    """No codes ⇒ no column content, no key, no break line. A legend on a spotless recording
    teaches the reader that the marks are decoration."""
    s = make_stitched_session()
    header, laps, trailer = _csv_rows(s)
    assert all(r[header.index("quality")] == "" for r in laps)
    assert not [r for r in trailer if r[0].startswith("summary: quality ")], trailer
    doc = _write_report(s)
    assert "Analysis Function" not in doc and "Break in series" not in doc
    print("test_a_clean_session_gains_no_key_to_read_past OK")


def test_a_break_in_series_is_named_not_just_coded_on_both_writers():
    """[b] says only THAT the recording is not continuous. Both files also say WHICH break — a
    skipped chapter here — because the code without the reason is not actionable."""
    s = make_session()
    s.skipped_chapters = ["GX020060.MP4"]
    header, laps, trailer = _csv_rows(s)
    assert all("[b]" in r[header.index("quality")] for r in laps)
    named = [r[3] for r in trailer if r[0] == "summary: break in series"]
    assert len(named) == 1 and "could not be read" in named[0], trailer
    text = "".join(ET.fromstring(_write_report(s)).itertext())
    assert "Break in series:" in text and "could not be read" in text
    print("test_a_break_in_series_is_named_not_just_coded_on_both_writers OK")


# ------------------------------------------------- the channels CSV carries its lap's markers
def _channels(session, lap_id):
    """(header, rows, raw lines) of a written channels CSV for `lap_id`."""
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "channels.csv")
        export_data.write_channels_csv(path, session, lap_id)
        with open(path, newline="", encoding="utf-8") as f:
            raw = f.read()
    rows = list(csv.reader(raw.splitlines()))
    return rows[0], rows[1:], raw.split("\r\n")


def _v043_channels_lines(session, lap_id):
    """What v0.43.0's `write_channels_csv` wrote for this lap, line by line — its body verbatim
    (header = the `lap_channels` keys, every value `repr(float(.))`), so the appended columns can
    be held to leaving every byte of the old ones where it was."""
    cols = session.lap_channels(lap_id)
    names = list(cols)
    arrays = [cols[k] for k in names]
    n = min((len(a) for a in arrays), default=0)
    buf = io.StringIO(newline="")
    w = csv.writer(buf)
    w.writerow(names)
    for i in range(n):
        w.writerow([repr(float(a[i])) for a in arrays])
    return buf.getvalue().split("\r\n")


def test_the_channels_csv_states_its_lap_and_the_laps_csvs_markers_for_it():
    """W41: a provisional session's laps CSV marks every row `[p]` and its report leads with
    PROVISIONAL, but `<stem>_lapN_channels.csv` — whose `elapsed_s` and `dist_m` count from that
    same unconfirmed line — said nothing, and did not even carry its own lap number. Now each row
    ends in the laps CSV's own `lap`, `flag` and `quality` cells for that lap, and every byte
    before them is what v0.43.0 wrote."""
    s = make_session()
    s.track_name = None                       # the real provisional condition
    assert not s.timing_verified
    lheader, laps, _trail = _csv_rows(s)
    by_lap = {r[0]: r for r in laps}
    for lap_id in (0, 1, 2):
        header, rows, lines = _channels(s, lap_id)
        k = len(s.lap_channels(lap_id))
        assert header[k:] == ["lap", "flag", "quality"], header
        row = by_lap[str(lap_id + 1)]
        want = [row[lheader.index(c)] for c in ("lap", "flag", "quality")]
        assert rows and all(r[k:] == want for r in rows), (lap_id, rows[0][k:], want)
        assert all("[p]" in r[k + 2] for r in rows), rows[0][k:]
        # The old columns, byte for byte: each line is v0.43.0's line plus the appended cells.
        old = _v043_channels_lines(s, lap_id)
        assert len(lines) == len(old), (len(lines), len(old))
        for new_line, old_line in zip(lines, old, strict=True):
            if old_line:
                assert new_line.startswith(old_line + ","), (new_line[:80], old_line[:80])
    # The dropout lap carries both marks and the laps CSV's word for its ⚠.
    _h, rows, _l = _channels(s, 2)
    assert rows[0][-2:] == [export_data.DROPOUT_FLAG, "[p] [u]"], rows[0][-3:]
    print("test_the_channels_csv_states_its_lap_and_the_laps_csvs_markers_for_it OK")


def test_a_verified_clean_lap_writes_empty_markers_not_a_word():
    """The common case stays quiet: a verified session's clean lap writes "" in both marker
    columns (the laps CSV's own empty cells), and only its lap number."""
    s = make_session()
    assert s.timing_verified, "fixture must start verified (it carries a track name)"
    _h, rows, _l = _channels(s, 1)
    assert rows[0][-3:] == ["2", "", ""], rows[0][-3:]
    assert len({tuple(r[-3:]) for r in rows}) == 1
    print("test_a_verified_clean_lap_writes_empty_markers_not_a_word OK")


def test_an_excluded_laps_channels_carry_the_laps_csvs_word_for_it():
    """A lap the laps CSV leaves out under ⊘ is named in its trailer as `excluded-<reason>`;
    exported on its own, its channels say the same word in `flag`."""
    s = make_session()
    s.excluded_lap_reasons = lambda: {2: "stopped"}
    s.excluded_lap_rows = lambda: [{"idx": 2, "time": 12.0, "dist": 500.0, "entry": 10.0}]
    trailer = export_data.excluded_trailer(s)
    assert trailer and trailer[0][2].startswith("excluded-stopped:"), trailer
    _h, rows, _l = _channels(s, 2)
    assert rows[0][-2] == "excluded-stopped", rows[0][-3:]
    print("test_an_excluded_laps_channels_carry_the_laps_csvs_word_for_it OK")


def test_the_report_says_which_version_wrote_it_invisibly():
    """The exported page names the Pacer that wrote it, in the HTML generator meta tag — and ONLY
    there, so the page a person reads does not change."""
    from studio import APP_NAME, __version__
    doc = _write_report(make_stitched_session())
    tag = f'<meta name="generator" content="{APP_NAME} {__version__}"/>'
    assert tag in doc, doc[:600]
    head, body = doc.split("<body>", 1)
    assert tag in head and __version__ not in body, "the version must not be visible"
    print("test_the_report_says_which_version_wrote_it_invisibly OK")


def test_a_burned_frame_gets_words_and_never_a_code():
    """THE THIRD SURFACE FAMILY. #272 adopted `[e]`/`[p]`/`[u]`/`[b]` for the tables that leave the
    app, and named the burned-in overlay export as the one leaving-the-app surface still carrying
    nothing. Its own rule is PER SURFACE FAMILY before per marker, and a frame of video is its own
    family: no key, no hover, no margin for a legend, watched by people who have never seen pacer.

    So the frame gets WORDS, never codes — a `[p]` in the corner of a video is a letter the viewer
    cannot decode and the file cannot explain. The words are the app's own: "ESTIMATED" and
    "GPS LOW" are literally the lap panel's data-quality chip, and "PROVISIONAL" is what the map
    banner, the export dialog and `[p]`'s own meaning already call it.

    Two conditions are REFUSED and that is asserted too, because a vocabulary that quietly grows is
    the failure this decision table exists to prevent: `[b]` (a clip is one window, not a series a
    reader can compare across) and the per-lap GPS-dropout ⚠ (it changes per lap, and the SESSION
    scope would have to raise and drop a mark mid-clip)."""
    from studio import data_quality
    s = make_session()
    assert data_quality.burned_timing_stamp(s) == [], "a clean session burns nothing"

    s.track_name = None                       # the real provisional condition
    lines = data_quality.burned_timing_stamp(s)
    assert lines == [data_quality.STAMP_PROVISIONAL], lines
    assert lines[0].startswith("PROVISIONAL"), lines

    # A break in series marks the CSV and the report, and never the frame.
    s.skipped_chapters = ["GX020060.MP4"]
    assert data_quality.break_in_series(s), "fixture must now carry the [b] condition"
    assert data_quality.MARK_BREAK_IN_SERIES in data_quality.session_marks(s)
    assert data_quality.burned_timing_stamp(s) == [data_quality.STAMP_PROVISIONAL]

    # ...and the dropout lap the CSV marks [u] adds nothing to the frame either: the stamp is
    # session-scoped, like session_marks and unlike lap_marks.
    dropouts = set(s.dropout_lap_ids())
    assert dropouts, "fixture must carry a dropout lap"
    assert data_quality.MARK_LOW_RELIABILITY in data_quality.lap_marks(s, next(iter(dropouts)))
    assert data_quality.burned_timing_stamp(s) == [data_quality.STAMP_PROVISIONAL]

    # No code, in any string this family can burn.
    burnable = (data_quality.STAMP_PROVISIONAL, data_quality.STAMP_ESTIMATED,
                data_quality.STAMP_LOW_GPS)
    for text in burnable:
        for code in data_quality.MARK_ORDER:
            assert code not in text, (code, text)
    print("test_a_burned_frame_gets_words_and_never_a_code OK")


def test_the_clips_line_says_the_lap_cards_track_and_date_and_nothing_invented():
    """A CLIP SENT TO SOMEONE SAID A LAP AND A TIME FROM NOWHERE (wave 46): the exported overlay was
    the one leaving-the-app surface that named neither the track nor the day. Its line now says
    exactly what the lap card heads itself with — the SAME accessors, compared as text — and where
    the card has to invent ("Unknown track"), the line says nothing in its place: the date alone,
    or no line at all. The clipboard summary's second line is the same words, by the same
    function (`export_data.track_date_line`)."""
    s = make_session()
    s.track_name = "Lydd International"
    card = share_card.card_data(s, unit="kmh")
    assert card.track == "Lydd International" and card.date, card
    assert export_data.track_date_line(s) == f"{card.track} · {card.date}", \
        export_data.track_date_line(s)
    summary = export_data.stats_summary_text(s, "kmh").splitlines()
    assert summary[1] == export_data.track_date_line(s), summary[:3]
    s.track_name = None
    card = share_card.card_data(s, unit="kmh")
    assert card.track == "Unknown track", card.track          # the card invents a name...
    assert export_data.track_date_line(s) == card.date, export_data.track_date_line(s)  # ...the clip does not
    s.session_date = lambda: None
    assert export_data.track_date_line(s) == "", "nothing to say, and nothing said"
    print("test_the_clips_line_says_the_lap_cards_track_and_date_and_nothing_invented OK")


if __name__ == "__main__":
    test_csv_trailer_states_the_ideals_sample()
    test_csv_trailer_stays_ascii()
    test_report_prints_the_ideal_with_its_caption_and_sentence()
    test_card_carries_the_lap_count_next_to_the_gap()
    test_every_exported_ideal_agrees_with_every_other()
    test_stats_summary_values_equal_the_session_accessors()
    test_absent_signals_are_groups_and_dashes_never_zeros()
    test_driving_group_states_the_coasting_instrument()
    test_degenerate_ideal_is_withheld_from_every_surface_together()
    test_the_clipboard_summary_states_the_timing_too()
    test_pace_group_follows_the_pages_gate_not_the_pace_summarys()
    test_report_states_what_the_timing_is_worth()
    test_the_exported_timing_names_the_clock_state_in_the_chips_word()
    test_clipboard_text_is_plain_and_complete()
    test_writers_are_atomic_and_leave_no_partial_file()
    test_a_users_own_tmp_file_beside_the_target_survives()
    test_csv_gained_a_quality_column_and_flag_is_byte_identical()
    test_a_provisional_session_is_marked_on_every_csv_row()
    test_every_code_a_file_emits_is_decoded_by_its_key_in_both_writers()
    test_a_clean_session_gains_no_key_to_read_past()
    test_a_break_in_series_is_named_not_just_coded_on_both_writers()
    test_the_channels_csv_states_its_lap_and_the_laps_csvs_markers_for_it()
    test_a_verified_clean_lap_writes_empty_markers_not_a_word()
    test_an_excluded_laps_channels_carry_the_laps_csvs_word_for_it()
    test_the_report_says_which_version_wrote_it_invisibly()
    test_a_burned_frame_gets_words_and_never_a_code()
    test_the_clips_line_says_the_lap_cards_track_and_date_and_nothing_invented()
    print("\nALL EXPORT-DISCLOSURE TESTS PASSED")
