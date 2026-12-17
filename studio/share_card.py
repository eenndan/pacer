"""Shareable lap card (image): the zero-hardware viral output.

A single portrait PNG a kart racer posts after a good session — the one social artifact no
competitor (RaceChrono / TrackAddict / AiM / Garmin) ships. It composes the session's headline
numbers into a tidy, palette- and unit-honouring card: track + date, the best lap (hero), the
Δ-to-ideal (the honest per-point envelope, NOT a drivable lap), the #1 coaching opportunity (or
the corners tied for it, when the Coaching page cannot rank them), a speed-coloured map thumbnail,
and a subtle "pacer" wordmark.

TWO LAYERS, deliberately split so the numbers are testable without Qt:

  * ``card_data(session, *, unit)`` — a PURE function reading ONLY Session accessors (no Qt, no
    new analysis). Returns ``CardData`` with everything the card shows plus the HONESTY verdict
    (``blocked`` / ``stamp``): a card must NEVER present provisional-start-line or data-quality-
    degraded timing as a verified brag. app.py greys the actions out when ``blocked`` and stamps
    the render when ``stamp`` is set — this module decides, the views obey.
  * ``render_card(data, map_png, *, palette)`` — the Qt composition (QImage + QPainter). It takes
    the map thumbnail as PNG BYTES, drawn by ``lap_map_png`` from the best lap's own trace on the
    live map's speed ramp — no longer grabbed off the live MapView, which put whatever the app was
    showing on the card (EXP-3). The line is ``trace_paint``'s, the debrief hero's painter, with
    the start/finish mark, the opportunity corner ringed and the speed key (cool/share-card).

Honesty rules (single-sourced here so both the menu action and the toast obey them):
  * PROVISIONAL start line (``not session.timing_verified``) OR no valid best lap ⇒ ``blocked``
    (no shareable card — an unverified lap time is not a brag).
  * DATA-QUALITY DEGRADED timing (``session.timing_quality.degraded``, e.g. the media-clock
    fallback, which places each fix only within its ~1 s GPS packet, or low GPS) ⇒ a card, but
    STAMPED "estimated timing" so the number is never passed off as exact.

Palette + units: the Δ-to-ideal and the opportunity colour route through ``theme``'s palette
accessors (so the colour-blind option recolours the card too); the apex-speed deficit in the
reason sentence and any speed reads honour the active km/h ↔ mph unit.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
from PySide6.QtCore import QBuffer, QIODevice, QPointF, QRectF, Qt
from PySide6.QtGui import QColor, QFont, QFontMetrics, QImage, QPainter, QPen, QPixmap

from . import _jsonstore, coaching, data_quality, export_data, library, theme, trace_paint, units
from ._signal import PrintedGap, fmt_signed, fmt_time, fmt_unsigned, lap_label, printed_gap_ms

# The card is a portrait-ish social image. 1080×1350 is Instagram's 4:5 portrait — the most
# forgiving crop across feeds/stories/chat, and big enough for a legible hero number.
CARD_W = 1080
CARD_H = 1350

# The honest label for the Δ-to-ideal: the ideal is `session.ideal_total` — the quickest time the
# driver has done through each corner and each straight, stitched together — NOT a lap anyone
# actually drove. Kept consistent with the plots' "the SYNTHETIC ideal lap … Not a single drivable
# lap" wording (D1/#53). The sublabel is drawn UNELIDED at 24 px from `pad` against the
# card's 936 px content box — pinned by tests/test_share_card.py.
IDEAL_LABEL = "vs your ideal lap"

# The opportunity row's line when there are too few clean laps to rank a corner — and only then
# (`no_opportunity_line` gives every other no-opportunity state the Coaching page's own words).
NO_OPP_FEW_LAPS = "Drive a few more clean laps for coaching tips."


def ideal_sublabel(laps: int | None) -> str:
    """The honesty line under the Δ-to-ideal hero, CARRYING ITS SAMPLE SIZE.

    §5.4: this card is the app's most public surface and the least hoverable — it lands in a group
    chat with no tooltip and no page around it — and it was the one place the ideal was printed
    with no lap count while every in-app surface carried `ideal lap · N laps`. The ideal is
    an order statistic: `+0.95 s` over 5 laps and `+1.49 s` over 65 are the SAME DRIVING on the
    owner's D24 recording (corner_model.IdealSample has the measured table). A shared image
    claiming a gap without saying what it was minimised over invites exactly the comparison the
    number cannot support.

    `laps` is `session.ideal_sample().laps`. None (a session whose composite has no sample to
    state) falls back to the un-counted line rather than printing "over None laps" — the same
    None-not-zero rule the rest of the card follows.

    WIDTH, MEASURED, not assumed: the line is drawn unelided at 24 px in a 936 px content box.
    Measured on the real D24 export (Inter, the bundled face): the un-counted string is 661 px, the
    counted one 808 px at D24's 24 laps and 823 px at a 3-digit count (a 999-lap recording) — so
    the widest form it can print still clears the box by 113 px. Pinned by
    tests/test_share_card.py, which measures the WIDEST form rather than the shipped one."""
    if laps is None:
        return "your best corners and straights — not a single drivable lap"
    return (f"your best corners and straights over {laps} laps — "
            "not a single drivable lap")


def hero_delta_line(gap: float) -> str:
    """The Δ-to-ideal hero line, one coherent voice across both branches.

    A positive gap reads as time still on the table ("+1.49 s vs your ideal lap"); a gap at (or
    below) the even-epsilon means the best lap already sits ON the ideal, so it reads plainly as
    "level with your ideal lap" — never the doubled "on your ideal lap vs your ideal lap" template
    bug the two-branch string concat used to produce.

    The EVEN branch used to be the only outcome the card could ever print, because the old ideal
    was the pointwise minimum of the laps' cumulative-elapsed curves and therefore equalled the
    best lap time exactly on every recording. With the corner/straight composite it is a real
    guard rather than the shipped behaviour: `card_data` now withholds the gap entirely for the
    one state that can still produce a duplicate (one lap winning every segment), so this branch
    survives only for a rounding-level tie.

    A `PrintedGap` (what `card_data` passes) is level exactly when it PRINTS 0.00 (`prints_level`),
    the rule the Stats tile and the hero at the flag read: 5 ms is "+0.01 s", 4 ms is level."""
    if theme.ideal_on_the_table(gap):
        return f"+{fmt_unsigned(gap)} s {IDEAL_LABEL}"
    return "level with your ideal lap"


_MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


def pb_mark(standing: dict | None, best_s: float | None, prior_date: str | None = None) -> str:
    """The card's personal-best mark, "NEW PB · −0.10 s vs 30 Aug", or "" (QA JOURNEY-7: on the day
    the debrief announced a new PB, the card of that lap did not say so).

    `standing` is the load's ``library.pb_standing_for`` verdict, so the trust gates are its own
    (no PB on a provisional line or estimated timing), and only a BEAT earns a mark. Only of THIS
    lap: a start-line drag since the load re-times the laps, and a verdict about another number
    would put a PB on a lap that did not set it. `prior_date` is the beaten row's ISO date.

    Nor a beat inside timing precision (``library.within_timing_precision``): the debrief calls
    that lap level with the PB, and the card said "NEW PB · 0.00 s" for a 0.004 s beat — a
    difference the timing cannot resolve, in a figure that rounded to nothing (DOMAIN-6)."""
    if not standing or standing.get("kind") != "beat" or best_s is None:
        return ""
    if abs(float(standing.get("best", float("nan"))) - float(best_s)) > 5e-4:
        return ""
    gap = standing["improvement"]      # a `library.pb_gap`: printed by the rule its sentence is
    if library.within_timing_precision(float(gap)):
        return ""
    mark = f"NEW PB · {fmt_signed(-gap, 2, 's')}"
    # A PB from a session that could not read a chapter is the best of the laps read: the card
    # says so in the short form every clipped surface uses (`library.unread_short`, wave 42).
    short = library.unread_short(standing)
    tail = f" · {short}" if short else ""
    try:
        _y, m, d = (int(x) for x in str(prior_date).split("-"))
        return f"{mark} vs {d} {_MONTHS[m - 1]}{tail}" if 1 <= m <= 12 else mark + tail
    except ValueError:
        return mark + tail


@dataclass(frozen=True)
class TopOpp:
    """The card's coaching opportunity (already resolved to display strings): the #1 corner, or —
    when the measurement cannot rank the top corners apart (`coaching.lead_ties`) — the tied set,
    which is what the Coaching page's "Start with C5, C2 or C8" names."""

    corner_label: str    # "C4" — the corner, as the map's ring names it; a tie: "C5 · C2 · C8"
    time_lost_s: float   # median s lost vs the best lap's same corner (> 0) — vs the second-
    #                      quickest pass on a corner only the best lap reached (`sized`); a
    #                      tie: the lead's
    reason: str          # the human, numbers-only reason sentence (unit-aware, ESTIMATED-safe);
    #                      "" for a tie — a reason is one corner's, and no corner leads
    tied_low_s: float | None = None  # a tie: the smallest tied loss; None when one corner leads
    cids: tuple[int, ...] = ()       # the corner(s) the label names — ringed on the card's map
    # A figure measured to the second-quickest pass (`coaching.Evidence.one_off_s`): one corner, or
    # any of a tie's. Its baseline line says so (`opp_baseline`).
    sized: bool = False


# The heading over a tie. The page's own reason for refusing the crown is "closer together than
# your own lap-to-lap spread"; the card has one label row, so it says the verdict and leaves the
# reason to the page.
TIE_HEADING = "TOP OPPORTUNITIES · too close to rank"


def opp_heading(opp: TopOpp) -> str:
    """The label over the card's opportunity block: one corner is the BIGGEST; a tie is not."""
    return "BIGGEST OPPORTUNITY" if opp.tied_low_s is None else TIE_HEADING


def opp_loss(opp: TopOpp) -> str:
    """The time-lost figure beside the corner(s): "+0.13 s", or a tie's span "+0.13 to +0.06 s"
    — the same two ends the page's "+0.13 s down to +0.06 s" prints. A span whose ends round to
    one figure says so ("+0.15 s each") rather than printing "+0.15 to +0.15 s"."""
    hi = f"+{opp.time_lost_s:.2f}"
    if opp.tied_low_s is None:
        return f"{hi} s"
    lo = f"+{opp.tied_low_s:.2f}"
    return f"{hi} s each" if lo == hi else f"{hi} to {lo} s"


def opp_baseline(opp: TopOpp | None = None) -> str:
    """What the opportunity's figure is measured against, printed over it:
    "typical pass vs your best lap's" — or, for a figure measured to the second-quickest pass
    (`TopOpp.sized`, #750 re-review B), "typical pass vs your second-quickest pass", and over a
    tie with such a corner in it "typical pass vs your best passes".

    K2 (cool/card-and-keys): on the demo the card read "+0.32 s vs your ideal lap" and, lower down,
    "BIGGEST OPPORTUNITY C1 +0.36 s" — a part bigger than its whole, because the two gaps have
    different baselines and only one said so. The ideal gap is the best lap minus the stitch of the
    driver's best corners and straights; the opportunity is Coaching's `time_lost`, the median over
    the clean laps of (that lap's pass − the best lap's pass), which IS the typical pass minus the
    best lap's pass. "median vs your best lap" (the first wording) read as the median LAP against
    the best lap, 0.68 s on the demo, not 0.36 s; a corner's median pass is what the app calls its
    `stats.TYPICAL_PASS` (the slow-lap notes, MOMENTS), and the baseline is
    `coaching.LOSS_BASELINE`, the words the Coaching headline prints the same number with. A tie's
    span is the same statistic per corner, so the singular reads right over several corners too."""
    # Imported here, not at the top: the module's import line is being edited by another change.
    from .stats import TYPICAL_PASS

    if opp is not None and opp.sized:
        return (f"{TYPICAL_PASS} vs your best passes" if opp.tied_low_s is not None
                else f"{TYPICAL_PASS} vs your second-quickest pass")
    return f"{TYPICAL_PASS} {coaching.LOSS_BASELINE}'s"


@dataclass(frozen=True)
class CardData:
    """Everything the shareable card renders — pure display values off Session accessors.

    ``blocked`` (no shareable card) and ``stamp`` (an honesty stamp to burn on) carry the trust
    verdict so the menu action and the render read ONE decision. When ``blocked`` is True the
    other fields may be placeholders (the card is never built)."""

    track: str            # the track name, or "Unknown track"
    date: str             # "YYYY-MM-DD", or "" when the session has no wall clock at all (empty,
    #                       or a recording with no GPS). A GPS5-era clip DOES print a date here —
    #                       it stamps every fix from GPSU (see Session.session_date)
    best_time: str        # the best lap, m:ss.mmm (or "—")
    best_lap_id: int | None
    delta_to_ideal_s: float | None  # best_time − ideal_total > 0, or None (no ideal / one donor)
    ideal_laps: int | None          # clean laps the ideal was minimised over (IdealSample.laps);
    #                                 None when there is no gap to disclose. §5.4 — the card is the
    #                                 least hoverable surface the number reaches, so the sample
    #                                 travels WITH it rather than staying behind in a tooltip.
    unit: str             # the active speed unit id (km/h default) — for any speed reads
    top_opp: TopOpp | None          # the #1 opportunity (or the tied top set), or None (< MIN_LAPS
    #                                 clean laps / none losing)
    blocked: bool         # True ⇒ do NOT render a card (provisional / no valid lap)
    stamp: str            # "" or an honesty stamp to burn on the card ("estimated timing")
    pb: str = ""          # the personal-best mark beside "BEST LAP" (`pb_mark`), or ""
    provenance: str = ""  # what the time is worth, in the exported report's own words
    #                       (`provenance_line`), or "" — the footer then keeps its tagline
    no_opp: str = ""      # the line in the opportunity's place when `top_opp` is None
    #                       (`no_opportunity_line`), or "" — the row is then left empty
    best_warn: str = ""   # "⚠ GPS dropout — not counted in your bests" when the best shown is
    #                       itself a ⚠ lap (`best_warning`), or ""
    synthetic: bool = False  # the synthetic demo (the window's `_demo_open`): no camera to name
    #                          in the footer (`card_footer`)


def provenance_line(session) -> str:
    """The card's footer provenance: the exported report's `Timing` row for a clean recording
    (`export_data.timing_meta`, the one string the report and the clipboard summary share —
    "verified start line · GPS9 true clock"), or "" for every other state.

    THE APP'S OWN WORDS, NOT A NEW CLAIM. A shared image is read with no Stats page beside it, so
    it says how the number was timed — but only in the wording the app already prints for that
    state. Only the clean state: a provisional line never makes a card (`blocked`), and a degraded
    clock is already stamped "estimated timing (est)" in the header; the report's degraded row is a
    paragraph, and a footer reading "GPS9 true clock" on a stamped card would contradict the stamp.
    Guarded like the card's other optional reads."""
    try:
        if not session.timing_verified or session.timing_quality.degraded:
            return ""
        return export_data.timing_meta(session)
    except Exception:  # noqa: BLE001 — a card without a provenance line beats no card
        return ""


def best_lap_tag(lap_id: int) -> str:
    """"★ lap 13": which lap the best time is, in the lap table's words (its ★ and its 1-based
    `lap_label`). Both cards print it beside the time — the lap-strip card first, and the lap card
    since W46, which printed "BEST LAP 0:44.950" and never said which lap, so a friend sent the card
    and the video of lap 13 could not match the two. One function, so the two cards cannot word the
    same lap two ways. A one-lap session's only lap wears it too: the table stars it."""
    return f"★ lap {lap_label(lap_id)}"


# The footer's words for the clean clock. The report's `Timing` row says "GPS9 true clock" — the
# app's name for the per-fix GPS timestamps the camera's receiver writes (Inspect's "Time axis",
# `provenance.py`; `media_clock.py`'s module doc). Inside the app that sits beside a DATA TRUST
# card and an Inspect panel; on an image in a group chat "GPS9" is a GPMF stream name nobody
# outside the app can read. The same fact in plain words: the times come off the camera's GPS clock
# (not the video's frame clock, which the degraded state's "estimated timing" stamp covers).
_REPORT_CLOCK = "GPS9 true clock"
CARD_CLOCK = "timed on the camera's GPS clock"
# The same clock on the synthetic demo, which no camera recorded: its GPS track is `make_demo`'s.
DEMO_CLOCK = "synthetic demo · timed on its generated GPS track"


def card_footer(provenance: str, synthetic: bool = False) -> str:
    """The lap card's footer: `provenance` (the report's own `Timing` row, `provenance_line`) with
    its clock named in words a stranger can read (`CARD_CLOCK`; `DEMO_CLOCK` for the `synthetic`
    demo, where "the camera's" named a camera that never existed), or the tagline when there is
    no clean provenance to state. The CLAIM is the report's — only clean timing gets a line at
    all — so the card still says nothing the app does not; it is the wording that is the card's.

    Both cards' footer: the lap-strip card carries the same `provenance` and draws it through this
    function, so the two images say one sentence."""
    if not provenance:
        return "race telemetry"
    return provenance.replace(_REPORT_CLOCK, DEMO_CLOCK if synthetic else CARD_CLOCK)


def best_warning(session, best_id: int | None) -> str:
    """The ⚠ cue for a best lap that is itself a ⚠ lap — "⚠ GPS dropout — not counted in your
    bests", the export dialogs' own line (`data_quality.not_counted_line`) — or "". The bests fall
    back to a ⚠ lap only when every lap wears one (bests.py), and the card printed it as "BEST
    LAP" with nothing the lap table gives that row (DECISIONS §28)."""
    return data_quality.not_counted_line(session, best_id)


def no_opportunity_line(session, opps) -> str:
    """The line the card prints where no corner leads, in the Coaching page's own words for the
    state it is in — or "" when the opportunity could not be read (the row is then left empty).

    The card used to print `NO_OPP_FEW_LAPS` for every such state, and it is true only for one:
    synthetic seed 3 with 4 clean laps lists five corners and ranks none, so its COACHING section,
    beside the card in the exported report, read "no corner clears its own lap-to-lap spread
    (median of 4 clean laps)" while the card asked for more laps. (Since cool/level-is-level every
    one of its rows is under the timing step and reads level, so both now say "no corner stands
    out vs your best lap"; the spread words are for a row past the step held back by its spread.)
    So:
      * corners listed, none ranked — the page's headline (`coaching.headline`), word for word;
      * too few clean laps — the card's own "drive a few more" line, the one state it is true of;
      * any other empty state (no corner losing time, GPS dropouts took the laps) — its title
        (`coaching.empty_state_copy`), the page's WHAT HAPPENED."""
    if opps is None:
        return ""
    try:
        if opps.enough and coaching.shown_rows(opps):
            return coaching.headline(opps)
        title, _body = coaching.empty_state_copy(opps, session)
    except Exception:  # noqa: BLE001 — an empty row beats a broken card
        return ""
    return NO_OPP_FEW_LAPS if title == coaching.FEW_LAPS_TITLE else title


def _read_opportunities(session):
    """`session.coaching_opportunities()`, or None when it raises — read ONCE per card (see
    test_the_card_build_reads_the_coaching_opportunity_once) and shared by the opportunity row
    and the line that stands in for it."""
    try:
        return session.coaching_opportunities()
    except Exception:  # noqa: BLE001 — the card degrades to "no opportunity", never crashes
        return None


def _sized(row) -> bool:
    """Whether a Coaching row's figure is measured to the second-quickest pass, not the best lap's."""
    return getattr(getattr(row, "evidence", None), "one_off_s", 0.0) > 0.0


def _top_opportunity(session, unit: str, opps=None) -> TopOpp | None:
    """The biggest coaching opportunity as a display row — or the corners tied with it — or None
    when the session has too few clean laps or no corner is losing time. Reuses the CANONICAL
    coaching model, sentence and tie rule (no new analysis), so the card can't drift from the
    panel. Fully guarded — a card must never be broken by a coaching hiccup. `opps` is the
    caller's read of the model (None: read it here)."""
    try:
        opps = opps if opps is not None else session.coaching_opportunities()
        if not opps.enough:
            return None
        # THE COACHING PAGE'S SHORTLIST, and its first row (`coaching.shortlist`, the one
        # definition every surface reads). RANKED rows only: `rows` also carries the corners the
        # per-corner evidence gate abstained on, and a card is the one surface that leaves the app.
        # Publishing "C1 +0.03 s" for a corner whose own middle-half of laps spans 0.20 s is
        # exactly the overclaim the gate exists to stop, so the card shows no opportunity instead.
        top = coaching.shortlist(opps)
        if not top:
            return None
        opp = top[0]  # ranked biggest-loss first
        # QA W1 REG-1: the Coaching page will not crown a lead its corners' own lap-to-lap spread
        # cannot separate ("Start with C5, C2 or C8: … so this cannot rank them"), and the card
        # printed "BIGGEST OPPORTUNITY C5" under it, on three of the four working-set recordings.
        # The page's rule, not a copy of it: `lead_ties` off the same rows and the same lead, named
        # in the page's order. The page names every tied corner; this one fixed-width row names
        # the first `_OPP_TIE_NAMES` and counts the rest (see there), so its names are always the
        # page's first ones and "N more" is exactly how many the page names after them.
        tied = coaching.lead_ties(list(opps.rows), opp.cid)
        if len(tied) > 1:
            named = tied if len(tied) <= _OPP_TIE_NAMES + 1 else tied[:_OPP_TIE_NAMES]
            extra = len(tied) - len(named)
            label = " · ".join(f"C{r.cid}" for r in named) + (f" · {extra} more" if extra else "")
            return TopOpp(corner_label=label, time_lost_s=float(tied[0].time_lost), reason="",
                          tied_low_s=float(tied[-1].time_lost),
                          cids=tuple(int(r.cid) for r in named),
                          sized=any(_sized(r) for r in tied))
        # The bare corner, as the map's ring labels it (W46). It used to carry the lap table's
        # ⟲/⟳ turn-sense codepoints, which nothing on the card explained, and which Inter does not
        # contain: the card drew them in a fallback face, thin and small, where they read as a
        # "reload" mark beside the corner (tests/test_glyph_vocabulary.py's ledger). The ringed
        # corner on the map already shows which way it turns; the app's tables keep their icon.
        label = f"C{opp.cid}"
        # The lever alone (QA JOURNEY-7): the "4 of 36 laps matched your best lap here" count was
        # the tail the card's one line cut mid-word ("4 of 36 laps match…"), and a shared image is
        # read by people for whom the lever is the news.
        return TopOpp(corner_label=label, time_lost_s=float(opp.time_lost),
                      reason=coaching.reason_sentence(opp, unit, reach=False, one_off=False),
                      cids=(int(opp.cid),), sized=_sized(opp))
    except Exception:  # noqa: BLE001 — the card degrades to "no opportunity", never crashes
        return None


def card_data(session, *, unit: str | None = None, pb_standing: dict | None = None,
              prior_date: str | None = None, synthetic: bool = False) -> CardData:
    """Assemble the card's display values from Session accessors ONLY (pure; no Qt, no new math).
    `pb_standing` / `prior_date` are the load's PB verdict and the beaten row's date, for the PB
    mark (`pb_mark`); the library is the app's to read, not the card's. `synthetic` is the
    window's word that this is the demo (`StudioWindow._demo_open`), for the footer.

    Honesty verdict (see the module doc): ``blocked`` when the timing is PROVISIONAL (unverified
    start line) or there is no valid best lap — an unverified lap time is not a brag. ``stamp`` is
    set (but the card still renders) when the timing is data-quality DEGRADED, so the number is
    shown honestly as estimated. The Δ-to-ideal is ``best_time − ideal_total`` (how far the best
    lap is off the stitched ideal), labelled honestly by the caller, or None where there is no
    honest gap to state — see below."""
    unit = units.normalize_unit(unit)
    track = (session.track_name or "Unknown track")

    best_id = session.best_lap_id()
    best_time = fmt_time(session.lap_time(best_id)) if best_id is not None else "—"

    # Δ-to-ideal: how far the best lap is off the synthetic ideal (the corner/straight composite).
    # Positive — a composite of per-segment minima cannot be slower than any lap that donated.
    # None, so the card omits the block entirely, when there is no ideal to state:
    #   * no corner partition / no clean lap (`ideal_total` is None), or
    #   * ONE lap won every segment (`ideal_donor_lap_id`), which is the degenerate case the whole
    #     feature used to be stuck in. The ideal is then that lap, so a Δ against it is a boast
    #     about nothing — the card would print "level with your ideal lap" over a session with a
    #     single usable lap. The house rule for a synthesized value that has collapsed onto a real
    #     one is to hide it (export_data.laps_summary, stats_panel's tile), not to dress it up.
    delta_ideal = None
    ideal_laps = None
    ideal_total = session.ideal_total()
    if best_id is not None and ideal_total is not None and session.ideal_donor_lap_id() is None:
        # The difference of the two PRINTED times (`printed_gap_ms`), as the Stats tile prints it.
        gap = PrintedGap.of_ms(printed_gap_ms(float(session.lap_time(best_id)), float(ideal_total)))
        delta_ideal = gap if gap > 0 else PrintedGap.of_ms(0)
        # THE SAMPLE TRAVELS WITH THE GAP (§5.4), off the same accessor the Stats tile caption and
        # the exported report read — `ideal_sample()`, not a count re-derived here. Read under the
        # gap's own gate so the two can never appear apart: a card that showed the Δ without the
        # count would be the exact surface this fixes. getattr-guarded like the card's other
        # optional reads, so a Session double without the accessor degrades to the un-counted line
        # rather than crashing the one artifact a user SENDS to someone.
        sample = getattr(session, "ideal_sample", lambda: None)()
        ideal_laps = getattr(sample, "laps", None)

    # HONESTY: an unverified (provisional) start line or no valid lap ⇒ no shareable card.
    provisional = not session.timing_verified
    blocked = provisional or best_id is None
    # A data-quality-degraded (media-clock packet spread / low-GPS) time still renders, but stamped.
    stamp = "estimated timing" if session.timing_quality.degraded else ""
    opps = _read_opportunities(session)
    top_opp = _top_opportunity(session, unit, opps) if opps is not None else None

    return CardData(
        track=track,
        date=session.session_date() or "",
        best_time=best_time,
        best_lap_id=best_id,
        delta_to_ideal_s=delta_ideal,
        ideal_laps=ideal_laps,
        unit=unit,
        top_opp=top_opp,
        no_opp=no_opportunity_line(session, opps) if top_opp is None else "",
        blocked=blocked,
        stamp=stamp,
        pb=pb_mark(pb_standing, session.lap_time(best_id) if best_id is not None else None,
                   prior_date),
        provenance=provenance_line(session),
        best_warn=best_warning(session, best_id),
        synthetic=synthetic,
    )


# --------------------------------------------------------------------------- Qt rendering
def _font(size: int, weight: QFont.Weight = theme.W_REGULAR) -> QFont:
    """A card font at an explicit PIXEL size (the card is a fixed-pixel canvas, so it must not
    scale with the screen's point DPI). Uses the theme's Inter face + fallback stack."""
    f = theme.ui_font(size, weight)
    f.setPixelSize(size)
    return f


# Title auto-fit: try these pixel sizes (biggest first) before falling back to eliding the smallest.
_TITLE_PX_STEPS = (58, 50, 44)
# The SAME two-step for the coaching reason — a full sentence, at the card's own 936 px measure.
# MEASURED, not chosen: the app's own longest opportunity sentence ("brake later / shorter (~0.50 s
# longer on the brakes), and it carries to the apex") is 1086 px at 30 px, i.e. 150 px past the
# content box and 78 px past the IMAGE, and it was drawn with neither a fit nor an elide — cut
# mid-word with ink in the last 4 pixel columns of the PNG. 27 px still overruns the widest at
# 977 px; 24 px holds every sentence the three fixtures produce (869 px worst), and anything longer
# still elides rather than smearing off the edge. This is the artifact a user SENDS to someone.
_REASON_PX_STEPS = (30, 27, 24)
# ...and for the opportunity's corner line, which shares its row with the right-aligned loss. One
# corner ("C12", under the 125 px its "C12 ⟲" took at 46 px) is nowhere near the loss; a TIE's
# names can be. Measured (Inter semibold, 46 px): the widest a real track makes, 12 corners' "C12 · C10 · C11 · 9 more",
# is 507 px beside the widest span "+9.99 to +9.99 s" at 368 px — 899 of 936 px with the gap, so
# it draws whole at 46. A pathological "C99 · C99 · C99 · 99 more" (576 px) takes the second step.
_OPP_PX_STEPS = (46, 40, 34)
_OPP_GAP = 24     # the least clear space between the corner line and the loss figure
# The figure's baseline on the heading row (`opp_baseline`). 28 first, the heading's own size and
# the smallest the card sets any other secondary line in (W46: at 24 it read at ~8.7 pt on a phone).
# Measured (Inter): beside "BIGGEST OPPORTUNITY" the widest, "… vs your second-quickest pass", is
# 565 of the 579 px left at 28; beside the tie heading 374 px are left, so a tie takes 24 as before.
_OPP_BASE_PX_STEPS = (28, 24, 22, 20)
# ...and for the line in the opportunity's place (`no_opportunity_line`). The two short lines keep
# the 28 px they always had; the Coaching headline, measured (Inter, regular), is 1101 px at 28 and
# 944 at 24 with "median of 4 clean laps", 887 at 22 with a three-digit count — so it draws whole
# at the last step, the footer's own size, on any session, and an elide stays a guard.
_NO_OPP_PX_STEPS = (28, 24, 22)
# A tie's corner row names at most this many corners and counts the rest: "C1 · C4 · C7 · 2 more".
# The CARD's cap, not the page's. The Coaching page's "Start with" names every tied corner
# (`coaching.corner_names`), but this row is fixed-width. Measured beside the widest span, a
# 12-corner track's tie named in full fits whole up to 5 corners at 46 px, 6 at 40 and 7 at 34;
# 8+ elide at 34, silently dropping corners, which a count never does. A lone remaining corner
# is named, not counted (even "C12" is narrower than "1 more"), so Sandown 3h's four-corner tie
# reads "C1 · C4 · C7 · C6" (355 px at 46), word for word the page's four.
_OPP_TIE_NAMES = 3

# Map plate: the thumbnail scales to this width; the plate's height then hugs the scaled thumbnail
# (L5 — a wide landscape grab no longer letterboxes into a fixed-tall plate), within these bounds.
MAP_PLATE_W = CARD_W - 2 * 72     # plate width == the card content width (pad = 72)
MAP_PLATE_H_MAX = 512
MAP_PLATE_H_MIN = 300
MAP_PLATE_INNER = 24              # inner margin between the thumbnail and the plate edge
MAP_TOP = 512                     # the plate's top under the full hero (best lap + Δ-to-ideal)

# THE ROOM AN ABSENT ROW LEAVES GOES TO THE MAP (W46). The card's rows sit at fixed y, so a card
# with no Δ-to-ideal (one lap, or one lap winning every segment) left a ~120 px hole under the time,
# and one with no ranked opportunity (one lap; a session whose only other lap is excluded) printed
# its one stand-in line where the heading goes and left ~170 px of canvas under it, against 58 px on
# a card with the full block. Each height is what that row takes on a card that has it: the Δ line
# and its sublabel move the plate from 438 to 512; the corner row and the reason sit 110 px under
# the opportunity's heading. A compact (height-bound) track then draws bigger; a wide one is
# width-bound and keeps its size, its plate hugging it as before (L5).
_IDEAL_BLOCK_H = 74
_OPP_DETAIL_H = 110


def map_room(data: CardData) -> tuple[int, int]:
    """(plate top, the plate's MAXIMUM height) for this card: `MAP_TOP` and `MAP_PLATE_H_MAX` on a
    card with every row, plus the room of each row it does not have (see `_IDEAL_BLOCK_H`). The app
    asks it for the thumbnail's height (`lap_map_png(plate_h_max=…)`), the renderer for the plate."""
    top = MAP_TOP if data.delta_to_ideal_s is not None else MAP_TOP - _IDEAL_BLOCK_H
    h_max = MAP_PLATE_H_MAX + (MAP_TOP - top) + (0 if data.top_opp is not None else _OPP_DETAIL_H)
    return top, h_max


def map_plate_height(thumb_w: int, thumb_h: int, h_max: int = MAP_PLATE_H_MAX) -> int:
    """L5: the map plate's height for a thumbnail of native size (thumb_w × thumb_h). The thumbnail
    is fit to the plate WIDTH (aspect-preserved); the plate is then made just tall enough to hug it
    (plus the inner margin), clamped to [MIN, h_max]. A wide landscape map → a short plate (little
    dead space); a near-square/portrait map → the full-height plate. `h_max` is the card's room
    (`map_room`). Pure, so the geometry is testable."""
    if thumb_w <= 0 or thumb_h <= 0:
        return h_max
    avail_w = MAP_PLATE_W - MAP_PLATE_INNER
    scaled_h = thumb_h * (avail_w / thumb_w)
    scaled_h = min(scaled_h, h_max - MAP_PLATE_INNER)  # never taller than the max plate
    return int(min(h_max, max(MAP_PLATE_H_MIN, scaled_h + MAP_PLATE_INNER)))


def _fit_line(p: QPainter, text: str, avail: int, steps: tuple[int, ...],
              weight: QFont.Weight = theme.W_REGULAR) -> tuple[str, QFont]:
    """Fit one line into `avail` px: try `steps` (biggest first) and take the first size that holds
    the whole string, else elide-right at the smallest so the tail is cut with an ellipsis instead
    of smearing off the edge of the image. Returns (text-to-draw, font).

    ONE fitting mechanism for the card, not two. This is `_fit_title`'s own two-step, generalised
    when the coaching reason turned out to be drawn with no fit at all (see `_REASON_PX_STEPS`) —
    a second mechanism would have been a second set of numbers to keep true."""
    if avail <= 0:
        avail = 1
    font = _font(steps[-1], weight)
    for px in steps:
        font = _font(px, weight)
        p.setFont(font)
        if p.fontMetrics().horizontalAdvance(text) <= avail:
            return text, font
    # Still too wide at the smallest step -> elide at that size.
    p.setFont(font)
    return p.fontMetrics().elidedText(text, Qt.ElideRight, avail), font


def _fit_title(p: QPainter, text: str, avail: int) -> tuple[str, QFont]:
    """Fit the track title into `avail` px of header width (M10) — a moderately long name just
    shrinks; one that still overruns the smallest step is elided so it cannot smear into the
    stamp. Short names take the first (biggest) size unchanged."""
    return _fit_line(p, text, avail, _TITLE_PX_STEPS, theme.W_SEMIBOLD)


def _draw_text(p: QPainter, x: int, y: int, text: str, font: QFont, colour: str,
               *, align_right_at: int | None = None) -> None:
    """Draw one baseline-anchored line; when ``align_right_at`` is given the text is right-aligned
    to that x (for the value column). ``y`` is the text baseline."""
    p.setFont(font)
    p.setPen(QColor(colour))
    if align_right_at is not None:
        fm = p.fontMetrics()
        x = align_right_at - fm.horizontalAdvance(text)
    p.drawText(x, y, text)


def render_card(data: CardData, map_png: bytes | None = None, *,
                palette: str | None = None) -> QImage:
    """Render the shareable lap card to a ``CARD_W×CARD_H`` ARGB QImage (never rendered when
    ``data.blocked`` — the caller guards that). ``map_png`` is the live MapView grabbed to PNG
    bytes (app.py's existing widget→PNG path); it is composited as the speed-coloured hero
    thumbnail (skipped cleanly when absent). ``palette`` selects the semantic hues so the card
    matches the app's active (incl. colour-blind) palette; restored on exit."""
    prev_palette = theme.active_palette()
    if palette is not None:
        theme.set_palette(palette)
    try:
        return _paint(data, map_png)
    finally:
        theme.set_palette(prev_palette)


def _paint(data: CardData, map_png: bytes | None) -> QImage:
    img = QImage(CARD_W, CARD_H, QImage.Format_ARGB32)
    img.fill(QColor(theme.C.canvas))
    p = QPainter(img)
    p.setRenderHint(QPainter.Antialiasing, True)
    p.setRenderHint(QPainter.TextAntialiasing, True)

    pad = 72
    right = CARD_W - pad

    # --- honesty stamp (data-quality degraded): a small "estimated timing (est)" chip up top so
    # the number is never passed off as exact. Palette-neutral amber, right-aligned in the header.
    # Drawn BEFORE the title so we can measure it and reserve its width when eliding the title.
    stamp_w = 0
    if data.stamp:
        stamp_txt = f"{data.stamp} {theme.ESTIMATED_MARK}"
        stamp_font = _font(26, theme.W_SEMIBOLD)
        p.setFont(stamp_font)
        stamp_w = p.fontMetrics().horizontalAdvance(stamp_txt)
        _draw_text(p, 0, 128, stamp_txt, stamp_font, theme.C.accent, align_right_at=right)

    # --- header: track + date ---
    # M10: fit a long user-typed track name to the width left of the stamp (a ~24px gap keeps it from
    # touching the stamp), auto-shrinking the 58px font a step or two first so a moderately long name
    # still reads big before it has to be cut, then eliding what still overruns. `_save_as_track`
    # accepts any length, so the flagship short name is unchanged while "Silverstone International
    # Circuit Grand Prix Layout" no longer smears into the stamp.
    title_avail = (right - (stamp_w + 24) if data.stamp else right) - pad
    title, title_font = _fit_title(p, data.track, title_avail)
    _draw_text(p, pad, 128, title, title_font, theme.C.text)
    if data.date:
        _draw_text(p, pad, 176, data.date, _font(30), theme.C.text_dim)

    # --- hero: the best lap, big ---
    _draw_text(p, pad, 240, "BEST LAP", _font(28, theme.W_SEMIBOLD), theme.C.text_muted)
    if data.best_warn:   # a ⚠ best (every lap flagged): its cue on the label row, in caveat amber
        x = pad + QFontMetrics(_font(28, theme.W_SEMIBOLD)).horizontalAdvance("BEST LAP") + 20
        warn, warn_font = _fit_line(p, data.best_warn, right - x, (28, 24, 21), theme.W_SEMIBOLD)
        _draw_text(p, x, 240, warn, warn_font, theme.C.accent)
    if data.pb:     # the PB standing, on the label row of the time it is about (JOURNEY-7)
        _draw_text(p, 0, 240, data.pb, _font(28, theme.W_SEMIBOLD), theme.ahead_colour(),
                   align_right_at=right)
    time_font = _font(132, theme.W_SEMIBOLD)
    _draw_text(p, pad, 360, data.best_time, time_font, theme.C.text)
    if data.best_lap_id is not None:
        # WHICH lap, on the time's own baseline in the best-lap hue — the lap-strip card's layout
        # and words (`best_lap_tag`). Measured (Inter): a >10-minute time and a 3-digit lap,
        # "10:44.950" + "★ lap 123", end at x 915 of the 1008 content edge; the fit is a guard.
        x = pad + QFontMetrics(time_font).horizontalAdvance(data.best_time) + 24
        tag, tag_font = _fit_line(p, best_lap_tag(data.best_lap_id), right - x, (38, 28),
                                  theme.W_SEMIBOLD)
        _draw_text(p, x, 360, tag, tag_font, theme.best_lap_colour())

    # --- Δ-to-ideal: how far off the achievable envelope, honestly labelled ---
    if data.delta_to_ideal_s is not None:
        # NEUTRAL INK, NOT THE LOSS HUE. The ideal is a stitch of the driver's best corners and
        # straights — the caption under it says "not a single drivable lap" — so the gap is not
        # time lost to anything that was driven, and the red the card used to paint it in read as
        # a mistake on the one image that leaves the app. The opportunity's loss below, which IS
        # measured against a lap that was driven, keeps the behind hue.
        _draw_text(p, pad, 424, hero_delta_line(data.delta_to_ideal_s),
                   _font(38, theme.W_SEMIBOLD), theme.C.text)
        _draw_text(p, pad, 460, ideal_sublabel(data.ideal_laps), _font(24), theme.C.text_muted)

    # --- map thumbnail (speed-coloured): composited from the grabbed MapView PNG ---
    # L5: a wide landscape MapView grab fits the plate by WIDTH, so a fixed-tall (512 px) plate
    # letterboxed the thumbnail with ~40% vertical dead space. Instead size the plate to the scaled
    # thumbnail (map_plate_height): scale to the plate width first, then make the plate exactly as
    # tall as that scaled map needs so the rainbow line fills the plate top-to-bottom.
    map_top, map_h = map_room(data)   # a row the card does not have gives the map its room
    plate_max = map_h
    scaled: QPixmap | None = None
    if map_png:
        pm = QPixmap()
        if pm.loadFromData(map_png, "PNG") and not pm.isNull():
            map_h = map_plate_height(pm.width(), pm.height(), plate_max)
            # Fit to the (now plate-hugging) rect, preserving aspect.
            scaled = pm.scaled(MAP_PLATE_W - MAP_PLATE_INNER, map_h - MAP_PLATE_INNER,
                               Qt.KeepAspectRatio, Qt.SmoothTransformation)
    # A track the given room cannot grow (width-bound) leaves part of it unused: split that part
    # above and below the plate, so it does not all pool under the last row again. Only the room
    # the card GAVE (`map_room`); a card with every row lays out exactly as before.
    map_top += min(plate_max - map_h, plate_max - MAP_PLATE_H_MAX) // 2
    map_rect = QRectF(pad, map_top, MAP_PLATE_W, map_h)
    p.setPen(QColor(theme.C.border))
    p.setBrush(QColor(theme.C.surface))
    p.drawRoundedRect(map_rect, 20, 20)
    if scaled is not None:
        # Centre the (now plate-hugging) thumbnail; still never upscaled past the plate.
        dx = int(map_rect.x() + (map_rect.width() - scaled.width()) / 2)
        dy = int(map_rect.y() + (map_rect.height() - scaled.height()) / 2)
        p.drawPixmap(dx, dy, scaled)

    # --- #1 coaching opportunity (ESTIMATED-safe reason sentence) ---
    opp_top = map_top + map_h + 56
    if data.top_opp is not None:
        opp = data.top_opp
        heading_font = _font(28, theme.W_SEMIBOLD)
        _draw_text(p, pad, opp_top, opp_heading(opp), heading_font, theme.C.text_muted)
        # The figure's baseline, right-aligned on the heading row so it sits over the figure it
        # qualifies (`opp_baseline`, K2). It takes what the heading leaves: the tie heading, the
        # widest, leaves 374 px for the line's 342 px at 24 px (measured, Inter), so the fit's later
        # steps are a guard.
        p.setFont(heading_font)
        base_avail = right - pad - p.fontMetrics().horizontalAdvance(opp_heading(opp)) - _OPP_GAP
        base, base_font = _fit_line(p, opp_baseline(opp), base_avail, _OPP_BASE_PX_STEPS)
        _draw_text(p, 0, opp_top, base, base_font, theme.C.text_muted, align_right_at=right)
        loss, loss_font = opp_loss(opp), _font(46, theme.W_SEMIBOLD)
        p.setFont(loss_font)
        loss_w = p.fontMetrics().horizontalAdvance(loss)
        # The corner(s) take what the figure leaves — see _OPP_PX_STEPS; one corner is always whole
        # at the first step, so its line draws exactly as it always has.
        names, names_font = _fit_line(p, opp.corner_label, right - pad - loss_w - _OPP_GAP,
                                      _OPP_PX_STEPS, theme.W_SEMIBOLD)
        _draw_text(p, pad, opp_top + 60, names, names_font, theme.C.text)
        # the time lost reads in the "behind" hue (time given away)
        _draw_text(p, 0, opp_top + 60, loss, loss_font, theme.behind_colour(),
                   align_right_at=right)
        # The reason is the only line on the card that is a SENTENCE, and it was the only one drawn
        # with neither an `align_right_at` nor a fit — see _REASON_PX_STEPS for what that measured.
        # A tie has none: a reason belongs to one corner, and the card has just said none leads.
        if opp.reason:
            reason, reason_font = _fit_line(p, opp.reason, right - pad, _REASON_PX_STEPS)
            _draw_text(p, pad, opp_top + 110, reason, reason_font, theme.C.text_dim)
    elif data.no_opp:
        # Fitted like every other line (`_NO_OPP_PX_STEPS`): the page's headline is the longest
        # line this row prints.
        line, line_font = _fit_line(p, data.no_opp, right - pad, _NO_OPP_PX_STEPS)
        _draw_text(p, pad, opp_top, line, line_font, theme.C.text_muted)

    # --- wordmark (subtle, bottom) ---
    # A LOWERCASE LOGOTYPE, BY DESIGN, and not a misspelling of the product: it is set as a
    # graphic (accent, semibold, paired with a muted tagline) in the way a wordmark is, and it
    # has been "a subtle 'pacer' wordmark" since the card was introduced (module docstring).
    # The WORDMARK form of the name convention in studio/__init__.py (formal "Pacer Studio",
    # prose "Pacer", wordmark "pacer"), and the only place that form is used.
    mark_font = _font(40, theme.W_SEMIBOLD)
    wordmark = "pacer"
    _draw_text(p, pad, CARD_H - 56, wordmark, mark_font, theme.C.accent)
    # The right of the footer says how the time was taken, in the report's words (`provenance`),
    # and keeps the tagline when there is nothing clean to say.
    p.setFont(mark_font)
    foot_avail = right - pad - p.fontMetrics().horizontalAdvance(wordmark) - _OPP_GAP
    foot, foot_font = _fit_line(p, card_footer(data.provenance, data.synthetic), foot_avail,
                                (28, 24, 22))
    _draw_text(p, 0, CARD_H - 56, foot, foot_font, theme.C.text_muted, align_right_at=right)

    p.end()
    return img


def card_to_png(image: QImage) -> bytes:
    """Encode a rendered card QImage to in-memory PNG bytes (the same QBuffer path app.py's report
    grab uses) — for the File ▸ Export save + tests that assert non-empty output."""
    buf = QBuffer()
    buf.open(QIODevice.WriteOnly)
    image.save(buf, "PNG")
    return bytes(buf.data())


def save_card_png(image: QImage, path: str) -> None:
    """Write a card QImage to `path` as PNG — the lap card's and the lap-strip card's one save.

    Encoded in memory first (the writer `QImage.save(path, "PNG")` used, so the same bytes), then
    put in place by `_jsonstore.write_bytes`: a disk filling part-way used to leave a 4,096-byte
    stump over the previous card, because `QImage.save(path)` opens the file truncated before it
    encodes. The writer keeps what the in-place save gave — a symlink written through, a read-only
    folder holding a writable card still saved, the file's own mode — and reports a failure with
    the path, the system's reason and whether the old card is intact (`export_data.
    write_failure_text`). An encode that fails (`QImage.save` returns False, never raises) raises
    the savers' own errno-less "could not write …" before any file is touched."""
    buf = QBuffer()
    buf.open(QIODevice.WriteOnly)
    if not image.save(buf, "PNG"):
        raise OSError(f"could not write {path}")
    _jsonstore.write_bytes(path, bytes(buf.data()))


# The thumbnail is drawn at the size the plate shows it (never resampled), inside this margin. It is
# the room an outermost corner's label needs outside its apex, and the band the speed key sits in.
_MAP_THUMB_PAD = 52
_MAP_LINE_PX = 7.0
# The live map's start/finish mark at this multiple of its size: 48 px across the 7-px line. At
# 1.5 (36 px, the live map's own proportion) it read as a speck once a phone shows the 1080-px
# image at ~400 px wide (looked at on the demo card).
_MARK_SCALE = 2.0
# The opportunity corner's ring (the debrief hero's, at the card's scale) and its label plate.
_RING_PX, _RING_RIM_PX, _RING_W_PX = 13.0, 8.0, 4.0
_FOCUS_LABEL_PX, _FOCUS_LABEL_GAP = 30, 34.0
# Every other corner: a small muted name, no plate — orientation, not a call to action.
_CORNER_LABEL_PX, _CORNER_LABEL_GAP = 22, 16.0
# The speed key (the hero's: low end, ramp, high end with the unit), in the bottom-left band.
_KEY_PX, _KEY_RAMP_PX, _KEY_RAMP_H = 22, 120.0, 6.0
_KEY_INSET = 24
# A corner name sits on its bend's outside, judged over the chord this many 10 Hz samples each side.
_OUTWARD_SAMPLES = 8


def lap_map_png(session, lap_id: int | None, *, unit: str | None = None,
                focus: tuple[int, ...] | None = None,
                plate_h_max: int = MAP_PLATE_H_MAX) -> bytes | None:
    """The card's map: `lap_id`'s own trace, speed-coloured on the live map's speed ramp, as PNG
    bytes sized for the plate. None when the lap has no drawable trace (the card then has no map).

    DRAWN FROM DATA, NOT GRABBED (EXP-3). The thumbnail used to be a grab of the live MapView, so
    the card carried whatever the app happened to show: three cards of one session, all headed
    "BEST LAP 1:07.479", had three different maps — green brake triangles after the load, corner
    stars after selecting lap 15, orange triangles once the playhead had wandered into lap 3 —
    none with a key, all with stray GPS scribbles off the circuit. The card states the best lap,
    so its map is the best lap: that lap's samples and nothing else, no glyph layers, the same
    picture whatever the window was doing when Share was pressed.

    The colours are the live speed rainbow's own (`map_render.rainbow_channel` + the palette's
    `rainbow_colors`), GPS-dropout gaps included, so the colour-blind palette recolours it too.

    WHERE, NOT ONLY HOW FAST (cool/share-card). The line is `trace_paint`'s, the debrief hero's
    painter: closed where the lap's two passes over the start line meet, with the live map's
    chequered start/finish mark and its arrow pointing the way the laps run. The corner(s) the card
    names as the opportunity are ringed and labelled on the track — the card said "C1" and showed
    no C1 — and every other corner is named small and muted; the speed key reads the ramp's two
    measured ends in the active unit. `focus` is the corners to ring; None takes the card's own
    opportunity (`_top_opportunity`, the very rows `card_data` reads). Corners are drawn only on
    the session's best lap, the lap their apexes are measured on. `plate_h_max` is the plate's room
    on this card (`map_room`): a card without a Δ-to-ideal or an opportunity block gives it more."""
    try:
        tr = trace_paint.lap_trace(session, lap_id, unit)
    except Exception:  # noqa: BLE001 — a card without its map beats no card
        return None
    if tr is None:
        return None
    x0, x1, y0, y1 = trace_paint.bounds(tr.xs, tr.ys)
    w = MAP_PLATE_W - MAP_PLATE_INNER
    h_max, h_min = plate_h_max - MAP_PLATE_INNER, MAP_PLATE_H_MIN - MAP_PLATE_INNER
    scale = min((w - 2 * _MAP_THUMB_PAD) / ((x1 - x0) or 1.0),
                (h_max - 2 * _MAP_THUMB_PAD) / ((y1 - y0) or 1.0))
    h = int(min(h_max, max(h_min, (y1 - y0) * scale + 2 * _MAP_THUMB_PAD)))
    fit = trace_paint.TraceFit(scale, w / 2, h / 2, (x0 + x1) / 2, (y0 + y1) / 2)
    img = QImage(w, h, QImage.Format_ARGB32_Premultiplied)
    img.fill(Qt.transparent)
    p = QPainter(img)
    p.setRenderHint(QPainter.Antialiasing, True)
    p.setRenderHint(QPainter.TextAntialiasing, True)
    px, py = trace_paint.paint_trace(p, tr, fit, _MAP_LINE_PX)
    placed: list[QRectF] = []
    if tr.speed_lo and tr.speed_hi:
        key_font = _font(_KEY_PX)
        base = h - _KEY_INSET
        kw = trace_paint.paint_speed_key(p, _KEY_INSET, base, tr.speed_lo, tr.speed_hi, key_font,
                                         _KEY_RAMP_PX, _KEY_RAMP_H, gap=12)
        fm = QFontMetrics(key_font)
        placed.append(QRectF(_KEY_INSET, base - fm.ascent(), kw, fm.height()))
    finish = trace_paint.finish_at(session, tr.xs, tr.ys)
    if finish is not None:
        at = fit.point(finish[0], finish[1])
        trace_paint.paint_finish_mark(p, at, finish[2], finish[3], _MARK_SCALE)
        placed.append(trace_paint.finish_mark_rect(at, _MARK_SCALE))
    _paint_corners(p, session, lap_id, unit, focus, fit, px, py, QRectF(0, 0, w, h), placed)
    p.end()
    return card_to_png(img)


def _paint_corners(p: QPainter, session, lap_id, unit, focus, fit, px, py, box: QRectF,
                   placed: list[QRectF]) -> None:
    """The card map's corner names: the focus corner(s) ringed in the accent with a plate, then the
    rest small and muted, each placed outward from the trace's centroid and clear of what is
    already down (`trace_paint.label_rect`, the hero's placement). Guarded: a card whose corners
    cannot be read is a card without names, never a broken card."""
    try:
        if lap_id is None or lap_id != session.best_lap_id():
            return
        apexes = trace_paint.corner_apexes(session.corners.corner_map_markers())
        if focus is None:
            opp = _top_opportunity(session, units.normalize_unit(unit))
            focus = opp.cids if opp is not None else ()
    except Exception:  # noqa: BLE001
        return
    ok = np.isfinite(px) & np.isfinite(py)
    mx, my = float(np.mean(px[ok])), float(np.mean(py[ok]))
    line = (px, py, _MAP_LINE_PX / 2 + 3)    # a name keeps 3 px off the line's edge

    def outward(c: QPointF) -> float:
        """The bend's OUTSIDE at apex `c`: from the midpoint of the chord a few samples either side
        to the apex. The hero's "away from the centroid" put the names of two neighbouring infield
        corners side by side on a real track, where they read as one pair; a name on its own
        bend's outside cannot be mistaken for the next corner's."""
        d = np.where(ok, np.hypot(px - c.x(), py - c.y()), np.inf)
        i, k, n = int(np.argmin(d)), _OUTWARD_SAMPLES, len(px)
        a, b = max(i - k, 0), min(i + k, n - 1)
        vx, vy = c.x() - (px[a] + px[b]) / 2, c.y() - (py[a] + py[b]) / 2
        if not (np.isfinite(vx) and np.isfinite(vy)) or math.hypot(vx, vy) < 2.0:
            return math.atan2(c.y() - my, c.x() - mx)      # a straight: away from the centroid
        return math.atan2(vy, vx)

    rings = [(cid, fit.point(*apexes[cid])) for cid in focus if cid in apexes]
    for _cid, c in rings:
        trace_paint.paint_ring(p, c, _RING_PX, QColor(theme.C.surface), _RING_RIM_PX, _RING_W_PX)
        placed.append(QRectF(c.x() - _RING_PX, c.y() - _RING_PX, 2 * _RING_PX, 2 * _RING_PX))
    focus_font = _font(_FOCUS_LABEL_PX, theme.W_SEMIBOLD)
    fm = QFontMetrics(focus_font)
    for cid, c in rings:
        text = f"C{cid}"
        tw, th = fm.horizontalAdvance(text) + 24, fm.height() + 8
        rect = trace_paint.label_rect(c, outward(c), tw, th, placed, box, _FOCUS_LABEL_GAP,
                                      line)
        placed.append(rect)
        p.setPen(QPen(QColor(theme.C.accent), 2.0))
        p.setBrush(QColor(theme.C.canvas))
        p.drawRoundedRect(rect, 10, 10)
        p.setFont(focus_font)
        p.setPen(QColor(theme.C.text))
        p.drawText(rect, Qt.AlignCenter, text)
    small = _font(_CORNER_LABEL_PX, theme.W_SEMIBOLD)
    fm = QFontMetrics(small)
    p.setFont(small)
    p.setPen(QColor(theme.C.text_muted))
    ringed = {cid for cid, _c in rings}
    for cid in sorted(apexes):
        if cid in ringed:
            continue
        c = fit.point(*apexes[cid])
        text = f"C{cid}"
        rect = trace_paint.label_rect(c, outward(c), fm.horizontalAdvance(text) + 8,
                                      fm.height(), placed, box, _CORNER_LABEL_GAP, line)
        placed.append(rect)
        p.drawText(rect, Qt.AlignCenter, text)
