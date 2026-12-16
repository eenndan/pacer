"""Regression tests for the Coaching page's layout + units (QA-sweep batch B24).

Four findings, all on ``studio/coaching_panel.py``:

  * L5-06 — at the app's own minimum window the Coaching page is a 280x196 panel with a 270 px
    viewport, and the three numeric columns took 198 of it unconditionally: the reason cell (the
    only column carrying prose) fell back to its header's own 100 px size hint, overflowed the
    viewport into a HORIZONTAL scrollbar over a table that could not show one whole row, and the
    header painted as a hard-clipped "How to find" — 82 px advancing inside a 100 px section, so
    the clip is the QSS padding and a naive width test PASSES it. All four headers also carried an
    empty tooltip, so there was nothing to hover for the full label either.
  * L5-08 — maximized, the page was 3 rows in 808 px (78 % dead canvas as measured after #B23's row
    growth; the sweep filed 79/83 %) while the model had 11 corners ranked and the modal fitted all
    11 in a third of the area. And every header was centred by `defaultAlignment` over left-aligned
    cells, so "How to find it" sat 611 px from the sentence it labels.
  * L5-09 — the ±σ column printed a bare "±0.12" while `coaching.reason_sentence` spells the
    IDENTICAL statistic "σ 0.12 s" — and since the model batch dropped summarize()'s top_n gate,
    both forms now meet on the shipped dialog (3 of 11 rows on the D24 three-chapter fixture). That
    column is now "Done it?" (a count over its denominator); the RULE it established — a table cell
    never states a number without the unit or sample that makes it checkable — is what is pinned.
  * L5-10 — the ESTIMATED brake-point hint's optimum could land a whole brake zone INSIDE the
    corner (D24's C10: "Brake ~50 m later" beside its own measured "~0.36 s longer on the
    brakes"), so a geometry gate took the metres off those rows. L7 then took the metres off
    every row — the hint said "later" at 33 of 33 working-set corners by construction
    (studio/docs/refused-2026-09.md §16) — and the gate went with them. What is pinned here
    now is the line that replaced it: a measured braking direction, whose row grows to hold it
    and whose hover counts the laps it ran over.

Every layout assertion here is on PIXELS (`rowHeight`, `columnWidth`, `sectionSize`, a real
`fontMetrics` advance against the section's own chrome) — never on `strings().elided`, which models
a single-line right-elide and reports these wrapped cells wrongly in both directions.

Run: QT_QPA_PLATFORM=offscreen python tests/test_coaching_panel_layout.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

os.environ["PACER_NO_MEDIA"] = "1"
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtCore import QRect, Qt  # noqa: E402
from PySide6.QtWidgets import (  # noqa: E402
    QApplication,
    QLabel,
    QStyle,
    QStyleOptionViewItem,
)

_APP = QApplication.instance() or QApplication([])

from studio import coaching, theme  # noqa: E402
from studio.coaching_panel import (  # noqa: E402
    _COL_CORNER,
    _COL_LOST,
    _PANEL_COL_PHASES,
    _PANEL_COL_REACH,
    _PANEL_COL_REASON,
    PANEL_TOP_N,
    REASON_MIN_PX,
    OpportunitiesPanel,
    _fit_reason_rows,
    _header_chrome_px,
)

theme.apply_theme(_APP)

# The panel geometry the app's OWN minimum window produces, measured on the real StudioWindow with
# the QA harness on fixture F.B: window 1047x434 -> Coaching page 280x196 -> table viewport 270 px.
# KEPT AT 280 THOUGH THE APP NO LONGER GOES THAT NARROW. Deleting the left column's hand-written
# 280 px minimum (it REPLACED the lap panel's honest 292 and squeezed the tab bar into scroll
# arrows — see tests/test_design_system.py check 4b) moved this floor to 292, so 280 is now 12 px
# STRICTER than anything a user can produce. That is the safe direction for a layout test, and
# widening it to match would be loosening a pin for no gain.
MIN_PANEL = (280, 196)


def _reason(kind=coaching.REASON_BRAKING, sigma=0.12):
    return coaching.Reason(kind=kind, contribution=0.05, apex_speed_deficit=2.4,
                           brake_extra_s=0.36, coast_extra_s=0.0, sigma=sigma)


def _evidence(i: int) -> coaching.Evidence:
    """Real per-corner evidence, alternating the two reach states — the "Done it?" cell's width and
    the reason sentence's extra clause both come from here, and both drive the row heights and
    column budget this whole batch is measured in."""
    reach_laps = 4 if i % 2 else 1
    return coaching.Evidence(
        n_laps=8, reach_laps=reach_laps,
        reach=coaching.REACH_REPEAT if reach_laps > 1 else coaching.REACH_RARE,
        iqr=0.02, abstain=coaching.ABSTAIN_NONE)


def _rows(n: int) -> list[coaching.Opportunity]:
    """n ranked corners, descending loss, each with a genuinely long reason sentence (the wrapped
    cell is what drives the row height this whole batch is measured in)."""
    kinds = (coaching.REASON_BRAKING, coaching.REASON_APEX, coaching.REASON_CONSISTENCY)
    return [coaching.Opportunity(
        cid=i + 1, direction=(1 if i % 2 else -1), time_lost=0.20 - 0.01 * i,
        entry_dist=100.0 * i, reason=_reason(kinds[i % 3], sigma=0.10 + 0.01 * i),
        phases=coaching.PhaseLoss(entry=0.05, apex=0.03, exit=0.01),
        evidence=_evidence(i)) for i in range(n)]


class _Session:
    """The two accessors the panel reads, nothing else (it is a pacer-free view)."""

    def __init__(self, rows, directions=None):
        # The theme rides on the summary in production (summarize computes it once), so build it
        # the same way here — a fixture with no theme never exercises the block above the table.
        self._opps = coaching.Opportunities(enough=True, n_laps=8, median_lap_id=3, rows=rows,
                                            theme=coaching.headline_theme(rows))
        self._dirs = directions or {}

    def coaching_opportunities(self):
        return self._opps

    def coaching_brake_direction(self):
        return self._dirs


def _panel(rows, size, directions=None) -> OpportunitiesPanel:
    """A real OpportunitiesPanel laid out at `size`, settled.

    The explicit 1x1 minimums stand in for the grid splitter: in the app the Coaching page is a
    splitter child that really is squeezed to 280x196 at the window's own minimum, whereas a
    free-standing widget cannot shrink past the table's minimumSizeHint (376 px here)."""
    p = OpportunitiesPanel(_Session(rows, directions))
    for w in (p, p.body, p.table):
        w.setMinimumSize(1, 1)
    p.resize(*size)
    p.show()
    for _ in range(4):
        _APP.processEvents()
    return p


# ------------------------------------------------------------------------------- L5-06
def test_narrow_panel_spends_its_width_on_the_prose():
    """L5-06: at the app's own minimum the columns must fit the viewport — no horizontal scrollbar
    — and the reason column must not be starved by the "Done it?" cell.

    On main: colw [64, 78, 56, 100] = 298 px inside a 270 px viewport, so BOTH scrollbars showed and
    the prose column got 100 px. "Done it?" is a glance cue whose content the reason sentence also
    spells out in words ("You have already done this — 4 of 8 laps"), so it is the one that
    yields."""
    p = _panel(_rows(6), MIN_PANEL)
    t = p.table
    widths = [t.columnWidth(c) for c in range(4)]
    viewport = t.viewport().width()

    assert t.isColumnHidden(_PANEL_COL_REACH), (
        "'Done it?' must yield when the reason cannot reach REASON_MIN_PX", widths, viewport)
    assert sum(widths) <= viewport, (
        "the columns must fit the viewport — a horizontal scrollbar hides the numeric columns the "
        "row is identified by", widths, viewport)
    assert not t.horizontalScrollBar().isVisible(), "no horizontal scrollbar at the app's minimum"
    assert widths[_PANEL_COL_REASON] > 100, (
        "the prose column must beat the header-size-hint fallback it used to sit at", widths)
    assert widths[_PANEL_COL_REASON] == viewport - widths[_COL_CORNER] - widths[_COL_LOST], (
        "the reason takes every pixel 'Done it?' freed", widths, viewport)
    print(f"test_narrow_panel_spends_its_width_on_the_prose OK "
          f"(reason {widths[_PANEL_COL_REASON]}px in a {viewport}px viewport, 'Done it?' dropped)")


def test_wide_panel_keeps_the_reach_column():
    """The "Done it?" drop is a BUDGET, not a deletion: once the reason clears REASON_MIN_PX the
    column is back. (This is the guard against 'fixing' L5-06 by simply removing a column.)"""
    p = _panel(_rows(6), (900, 600))
    t = p.table
    assert not t.isColumnHidden(_PANEL_COL_REACH), "'Done it?' must return when there is room"
    assert t.columnWidth(_PANEL_COL_REASON) >= REASON_MIN_PX, t.columnWidth(_PANEL_COL_REASON)
    print("test_wide_panel_keeps_the_reach_column OK "
          f"(reason {t.columnWidth(_PANEL_COL_REASON)}px, 'Done it?' shown)")


def test_each_row_says_its_count_once_and_its_bar_names_its_statistic():
    """QA JOURNEY-8 (2026-09-26): every row said "4 of 36 laps" twice — in "Done it?" and again at
    the end of the reason — and set "+0.15 s" of Time lost beside "typical lap +0.12 s", which a
    racer reads as one quantity stated twice (they are two statistics: a median over the laps, and
    the thirds of one lap's clock). The count is now said by whichever of the two the page shows —
    the reason carries it back while "Done it?" is hidden, so a narrow page drops no measured fact
    — and the bar names its statistic. It named the one lap it was measured on until COACHING-2
    made each third a median over the laps; it now states no sum (three medians add up to no lap's
    net and not to Time lost) and says "median over laps", a label no one reads as Time lost."""
    for size, hidden in ((MIN_PANEL, True), ((900, 600), False)):
        t = _panel(_rows(6), size).table
        assert t.isColumnHidden(_PANEL_COL_REACH) is hidden, size
        for r in range(t.rowCount()):
            count = f"{t.item(r, _PANEL_COL_REACH).text()} matched your best lap here"
            said = t.item(r, _PANEL_COL_REASON).text().count(count)
            assert said == (1 if hidden else 0), (size, t.item(r, _PANEL_COL_REASON).text())
    bar = _panel(_rows(3), (1400, 800)).table.cellWidget(0, _PANEL_COL_PHASES)
    labels = [lb.text() for lb in bar.findChildren(QLabel)]
    assert labels.count("median over laps") == 1, labels
    assert not any(t.startswith(("lap ", "typ")) or " s" in t for t in labels), labels
    print("test_each_row_says_its_count_once_and_its_bar_names_its_statistic OK")


def test_reason_header_never_paints_clipped():
    """L5-06: the header label must fit the width the STYLE paints into, or carry an ellipsis.

    The trap the sweep flagged: "How to find it" advances 82 px inside a 100 px section, so a naive
    `advance <= sectionSize` test PASSES while the pixels show a hard-clipped "How to find" — the
    QSS `QHeaderView::section` padding lives inside the section. So measure against the section's
    own chrome (its size hint minus the label's advance), which is what the fix elides against."""
    full = OpportunitiesPanel._COLUMNS[_PANEL_COL_REASON]
    for size in (MIN_PANEL, (360, 400), (520, 500), (1200, 800)):
        p = _panel(_rows(6), size)
        t = p.table
        hdr = t.horizontalHeader()
        item = t.horizontalHeaderItem(_PANEL_COL_REASON)
        chrome = _header_chrome_px(t, _PANEL_COL_REASON, item.text())
        avail = hdr.sectionSize(_PANEL_COL_REASON) - chrome
        painted = hdr.fontMetrics().horizontalAdvance(item.text())
        assert painted <= avail, (
            f"the header is clipped at {size}: {painted}px of '{item.text()}' in {avail}px "
            f"(section {hdr.sectionSize(_PANEL_COL_REASON)}px, chrome {chrome}px)")
        if item.text() != full:
            assert item.text().endswith("…"), ("a shortened header must SAY so", item.text())
            assert full in item.toolTip(), (
                "a shortened header must keep the full label on hover", item.toolTip())
        assert item.toolTip(), ("every header explains itself on hover", item.toolTip())
    print("test_reason_header_never_paints_clipped OK (4 widths)")


def test_every_header_carries_a_tooltip():
    """L5-06: all four panel headers had an EMPTY tooltip, so a clipped header had no escape."""
    p = _panel(_rows(6), MIN_PANEL)
    tips = [p.table.horizontalHeaderItem(c).toolTip() for c in range(4)]
    assert all(tips), tips
    print("test_every_header_carries_a_tooltip OK (4/4)")


# ------------------------------------------------------------------------------- L5-08
def test_page_fills_its_height_with_the_ranking():
    """L5-08: PANEL_TOP_N is the FLOOR, not a ceiling.

    Maximized (a 1432x808 panel on the real window) the page showed 3 rows in 786 px of table while
    the model had 11 ranked — 78 % dead canvas. Assert on PIXELS: a tall panel must fill most of its
    viewport, and must show more than the shortlist when the ranking has more."""
    tall = _panel(_rows(11), (1200, 800))
    t = tall.table
    used = sum(t.rowHeight(r) for r in range(t.rowCount()))
    avail = t.viewport().height()
    assert t.rowCount() > PANEL_TOP_N, (
        "a tall page must show more of the ranking than the shortlist", t.rowCount())
    # The remaining dead canvas is bounded by the MODEL now, not by a literal 3: either every ranked
    # row is on screen, or the next one genuinely would not fit.
    assert t.rowCount() == 11 or used + used / t.rowCount() > avail, (t.rowCount(), used, avail)
    shortlist_px = sum(t.rowHeight(r) for r in range(PANEL_TOP_N))
    assert used > 3 * shortlist_px, (
        "the page must occupy materially more canvas than the shortlist did", used, shortlist_px)
    print(f"test_page_fills_its_height_with_the_ranking OK ({t.rowCount()} of 11 rows, "
          f"{used}px used where the shortlist used {shortlist_px}px of {avail}px)")


def test_short_page_never_drops_below_the_shortlist():
    """The floor holds in the other direction: a page too short for one row still lists the
    shortlist (scrolling to reach a row beats not having it at all)."""
    p = _panel(_rows(11), MIN_PANEL)
    assert p.table.rowCount() == PANEL_TOP_N, p.table.rowCount()
    assert sum(p.table.rowHeight(r) for r in range(p.table.rowCount())) > \
        p.table.viewport().height(), "this fixture is only meaningful while the rows overflow"
    print(f"test_short_page_never_drops_below_the_shortlist OK ({p.table.rowCount()} rows)")


# One real D24 0062 reason sentence, verbatim — it is the string that exposed the gap below, and
# it straddles it only because it is exactly this long.
_D24_REASON = ("brake later / shorter (~0.32 s longer on the brakes), and it carries to the apex."
               " You have rarely done this — 2 of 24 laps.")


def _painter_text_rect(t, col):
    """The rect the DELEGATE really lays text out in for `col` — SE_ItemViewItemText, then the
    further `PM_FocusFrameHMargin + 1` per side that QCommonStyle's viewItemDrawText applies."""
    opt = QStyleOptionViewItem()
    opt.initFrom(t)
    opt.features = QStyleOptionViewItem.HasDisplay
    opt.rect = QRect(0, 0, t.columnWidth(col) - (1 if t.showGrid() else 0), 100)
    tr = t.style().subElementRect(QStyle.SE_ItemViewItemText, opt, t)
    inset = 2 * (t.style().pixelMetric(QStyle.PM_FocusFrameHMargin, opt, t) + 1)
    return tr.width() - inset, 100 - tr.height()


def test_a_reason_row_is_tall_enough_for_where_the_glyphs_actually_land():
    """L5-03, one layer further in — and this one cost a sentence its last word on the shipped page.

    The row-height fit measured the wrap at ``SE_ItemViewItemText``'s width. QCommonStyle's own
    ``viewItemDrawText`` then insets THAT rect by a further ``PM_FocusFrameHMargin + 1`` per side
    before laying the text out — 6 px on this style. Six pixels is not a rounding difference at this
    column's widths: measured on D24 0062, a reason cell 376 px by the old arithmetic is 370 px to
    the painter, and the row's sentence wraps to two lines at 376 and three at 370. The row was
    pinned two lines tall, painted its third line as "…", and the driver lost the end of the
    sentence with no action of their own.

    Asserted as the INVARIANT (every row clears the painter's own requirement) plus a proof that the
    test has teeth (somewhere in the sweep the naive measurement really is a line short)."""
    naive_would_fail, widths = 0, list(range(600, 921, 8))
    for w in widths:
        size = (w, 600)
        p = _panel(_rows(3), size)
        t = p.table
        for r in range(t.rowCount()):
            t.item(r, _PANEL_COL_REASON).setText(_D24_REASON)
        _fit_reason_rows(t, _PANEL_COL_REASON)
        avail, pad_v = _painter_text_rect(t, _PANEL_COL_REASON)
        fm = t.fontMetrics()
        need = fm.boundingRect(QRect(0, 0, avail, 0), Qt.TextWordWrap,
                               _D24_REASON).height() + pad_v
        opt = QStyleOptionViewItem()
        opt.initFrom(t)
        opt.features = QStyleOptionViewItem.HasDisplay
        opt.rect = QRect(0, 0, t.columnWidth(_PANEL_COL_REASON), 100)
        section = t.style().subElementRect(QStyle.SE_ItemViewItemText, opt, t).width()
        naive = fm.boundingRect(QRect(0, 0, section, 0), Qt.TextWordWrap,
                                _D24_REASON).height() + pad_v
        if naive < need:
            naive_would_fail += 1
        for r in range(t.rowCount()):
            assert t.rowHeight(r) >= need, (
                "a reason row must fit the text where the PAINTER lays it out, not where the "
                "section says it could", size, r, t.rowHeight(r), need,
                t.columnWidth(_PANEL_COL_REASON))
    assert naive_would_fail, (
        "no sweep width straddles the measure/paint gap any more — this test proves nothing until "
        "the fixture or the widths are re-chosen")
    print(f"test_a_reason_row_is_tall_enough_for_where_the_glyphs_actually_land OK "
          f"({naive_would_fail} of {len(widths)} widths would have dropped a line)")


def test_the_theme_block_never_squeezes_out_the_ranking():
    """The theme leads the page, and it YIELDS — the vertical twin of the ±σ/"Done it?" budget.

    MEASURED before the budget existed: the three-line summary wanted 159 of the 196 px the app's
    own minimum gives this page, so the layout handed the table a viewport 0 px TALL. A headline
    about a ranked list, with the ranked list gone. It sheds its second action, then its first,
    then itself, and whatever it sheds is on the header strip's tooltip, so the theme is demoted
    and never deleted.

    The block must also come BACK when the page grows: a fit that shows the full block only until
    the first squeeze is a ratchet, which is the failure mode widgets.WrapLabel's own docstring is
    about (measure from a cleared state, never from the last answer)."""
    p = _panel(_rows(6), MIN_PANEL)
    tb = p.theme_block
    assert tb.full_text(), "this fixture must actually produce a theme"
    assert tb.isHidden(), "the theme must yield rather than displace the ranking it is about"
    assert p.table.viewport().height() > 0 and p.table.rowCount() >= 1, (
        "the ranked list must survive the page's own minimum",
        p.table.viewport().height(), p.table.rowCount())
    assert tb.full_text() in p.summary_label.toolTip(), (
        "a shed theme must stay reachable on the header strip", p.summary_label.toolTip())

    # Roomy: the whole block, both actions, and it still leaves the table most of the page.
    p.resize(900, 800)
    for _ in range(6):
        _APP.processEvents()
    assert not p.theme_block.isHidden()
    shown = [lb for lb in p.theme_block.actions if not lb.isHidden()]
    assert len(shown) == 2, [lb.text() for lb in p.theme_block.actions]
    assert p.theme_block.height() < 800 * 0.35, p.theme_block.height()

    # ...and shrinking then re-growing gets every line back (no ratchet).
    p.resize(*MIN_PANEL)
    for _ in range(6):
        _APP.processEvents()
    assert p.theme_block.isHidden()
    p.resize(900, 800)
    for _ in range(6):
        _APP.processEvents()
    assert not p.theme_block.isHidden()
    assert len([lb for lb in p.theme_block.actions if not lb.isHidden()]) == 2
    print("test_the_theme_block_never_squeezes_out_the_ranking OK "
          f"(minimum: block hidden, table {p.table.rowCount()} rows; roomy: 2 actions back)")


# The Coaching page at the app's own 1440x900 default window: 515x417, measured on the real themed
# StudioWindow (jailed) on all four working-set recordings — the same panel on each.
DEFAULT_PANEL = (515, 417)


def _whole_rows(t) -> int:
    """Rows whose whole height is inside the table's viewport with nothing scrolled."""
    vp = t.viewport().height()
    return sum(1 for r in range(t.rowCount())
               if t.rowViewportPosition(r) >= 0 and t.rowViewportPosition(r) + t.rowHeight(r) <= vp)


def test_the_default_window_shows_the_top_three_whole():
    """UX-3: the page exists to answer "what do I work on", and at the default window its answer
    was below the fold.

    MEASURED on the real window at 1440x900 before the fix: an empty focus list (headline, a
    two-line invitation and two buttons — 98 px) and the theme (88-104 px) above the table left
    the ranking a 146-162 px viewport, so two of the top three rows were whole on SD_19_09,
    Sandown 3h and MK and ONE on SD_30_08. The empty list is one line now, and the table's
    shortlist is reserved before either block takes any height. This fixture is the owner's
    state — a known track, an empty focus list, a theme with both actions."""
    from studio import focus as F

    p = _panel(_rows(6), DEFAULT_PANEL)
    p.set_focus_report(F.Report(track="Stadium", outcomes=[]))
    for _ in range(6):
        _APP.processEvents()
    assert p.theme_block.full_text(), "this fixture must actually produce a theme"
    assert not p.focus_block.isHidden(), "the empty list keeps its one line at the default size"
    whole = _whole_rows(p.table)
    assert whole >= PANEL_TOP_N, (
        f"only {whole} of the top {PANEL_TOP_N} ranked rows are whole at the default window",
        p.table.viewport().height(), [p.table.rowHeight(r) for r in range(p.table.rowCount())],
        p.focus_block.height(), p.theme_block.height())
    # ONE line: the row is as tall as the Add button (plus the block's own margins), no taller.
    m = p.focus_block.layout().contentsMargins()
    one_line = max(p.focus_block.add_button.sizeHint().height(),
                   p.focus_block.empty_line.sizeHint().height()) + m.top() + m.bottom()
    assert p.focus_block.height() <= one_line, (p.focus_block.height(), one_line)
    assert all(b.isHidden() for b in p.focus_block.drop_buttons), \
        "an empty list has nothing to remove"
    assert "Pick up to" in p.summary_label.toolTip(), "the invitation is demoted, not deleted"
    print(f"test_the_default_window_shows_the_top_three_whole OK ({whole} whole rows in a "
          f"{p.table.viewport().height()} px viewport; focus {p.focus_block.height()} px, "
          f"theme {0 if p.theme_block.isHidden() else p.theme_block.height()} px)")


def _page_state(p) -> tuple:
    """Everything the height budget and the row fit decide, as one comparable value."""
    t = p.table
    return (t.verticalScrollBar().isVisible(), t.columnWidth(_PANEL_COL_REASON), t.rowCount(),
            tuple(t.rowHeight(r) for r in range(t.rowCount())),
            tuple(not a.isHidden() for a in p.theme_block.actions), p.theme_block.isHidden())


def _clipped_rows(t) -> list[tuple[int, int, int]]:
    """(row, pinned px, px its wrapped reason needs at the column's CURRENT width) for every row
    painted shorter than its text — the row whose last line paints as "…"."""
    from studio.coaching_panel import _reason_text_box
    avail, pad_v = _reason_text_box(t, _PANEL_COL_REASON, t.columnWidth(_PANEL_COL_REASON))
    fm = t.fontMetrics()
    out = []
    for r in range(t.rowCount()):
        need = fm.boundingRect(QRect(0, 0, avail, 0), Qt.TextWordWrap,
                               t.item(r, _PANEL_COL_REASON).text()).height() + pad_v
        if t.rowHeight(r) < need:
            out.append((r, t.rowHeight(r), need))
    return out


def test_the_shortlist_budget_settles_and_never_clips_a_row():
    """The shortlist reserve must converge, at every page height near the default.

    MEASURED on the real window (SD_30_08, 1440x900) with the reserve taken at the rows' CURRENT
    width: the three rows fit without the vertical scrollbar (190 px in 200) and not with it
    (204 px), so every fit toggled the bar, moved the reason column 12 px and pinned the rows for
    the width it had just left. The page flipped between the two states every ~0.4 s, and in one
    of them C7's "(est)" brake line painted as "…". The reserve is taken at the NARROW width now.

    The knife-edge only exists at a page width where the scrollbar's 12 px changes how a top row
    wraps, so the test FINDS those widths for this fixture first (and fails if there are none — a
    sweep that never reaches the edge proves nothing), then sweeps the page height across them.

    What it pins is the GEOMETRY that removes the edge, not the flip itself: this fixture settles
    either way when nothing re-lays it out, while the real window's periodic relayouts kept the
    lagging fit running. So: whenever the focus or theme block holds any height, the top rows fit
    even at the NARROW width — the blocks never take the pixels the scrollbar would need."""
    from studio import focus as F
    from studio.coaching_panel import _reason_text_box

    p = _panel(_rows(6), DEFAULT_PANEL)
    p.set_focus_report(F.Report(track="Stadium", outcomes=[]))
    t, fm = p.table, p.table.fontMetrics()
    bar = t.verticalScrollBar().sizeHint().width()

    def wraps(column_px):
        avail, _ = _reason_text_box(t, _PANEL_COL_REASON, column_px)
        return [fm.boundingRect(QRect(0, 0, avail, 0), Qt.TextWordWrap,
                                t.item(r, _PANEL_COL_REASON).text()).height()
                for r in range(min(PANEL_TOP_N, t.rowCount()))]

    edges = []
    for w in range(470, 600, 4):
        p.resize(w, DEFAULT_PANEL[1])
        for _ in range(8):
            _APP.processEvents()
        wide = t.columnWidth(_PANEL_COL_REASON) + (bar if t.verticalScrollBar().isVisible() else 0)
        if wraps(wide) != wraps(wide - bar):
            edges.append(w)
    assert edges, "no width where the scrollbar changes a top row's wrap: this sweep proves nothing"
    _, pad_v = _reason_text_box(t, _PANEL_COL_REASON, 300)
    unsettled, clipped, edge = [], [], []
    for w in edges[:4]:
        for h in range(340, 481, 4):
            p.resize(w, h)
            for _ in range(12):
                _APP.processEvents()
            first = _page_state(p)
            for _ in range(12):
                _APP.processEvents()
            if _page_state(p) != first:
                unsettled.append((w, h))
            if _whole_rows(t) >= PANEL_TOP_N and _clipped_rows(t):
                clipped.append((w, h, _clipped_rows(t)))
            blocks = not (p.focus_block.isHidden() and p.theme_block.isHidden())
            if blocks and not t.verticalScrollBar().isVisible():
                wide = t.columnWidth(_PANEL_COL_REASON)
                narrow = sum(max(t.rowHeight(r), n + pad_v)
                             for r, n in enumerate(wraps(wide - bar)))
                if narrow > t.viewport().height():
                    edge.append((w, h, narrow, t.viewport().height()))
    assert not unsettled, f"the page never settled at (width, height) {unsettled}"
    assert not clipped, f"a row paints shorter than its reason: {clipped}"
    assert not edge, ("the blocks took pixels the top rows need once the scrollbar shows "
                      f"(width, height, rows px at the narrow width, viewport): {edge}")
    print(f"test_the_shortlist_budget_settles_and_never_clips_a_row OK (widths {edges[:4]} × "
          "36 heights, 340-480 px)")


def test_every_header_sits_over_its_own_column():
    """L5-08: `defaultAlignment` centres every header. At a maximized 1220 px reason column that put
    "How to find it" 611 px from the left-aligned sentence it labels. Each header must take its own
    column's alignment — numbers right with their right-aligned cells, prose left with its cells."""
    p = _panel(_rows(6), (1200, 800))
    t = p.table
    for col, want in ((_COL_CORNER, Qt.AlignLeft), (_COL_LOST, Qt.AlignRight),
                      (_PANEL_COL_REACH, Qt.AlignRight), (_PANEL_COL_REASON, Qt.AlignLeft)):
        got = int(t.horizontalHeaderItem(col).textAlignment())
        assert got & int(want), (col, got, int(want))
        assert not got & int(Qt.AlignHCenter), ("a centred header floats off its data", col, got)
    # ...and the reason header's alignment really does match its own cells' (left, not right).
    assert not int(t.item(0, _PANEL_COL_REASON).textAlignment()) & int(Qt.AlignRight)
    print("test_every_header_sits_over_its_own_column OK")


# ------------------------------------------------------------------------------- L5-09
def test_reach_cell_never_states_a_count_without_its_denominator():
    """L5-09's rule, on the column that replaced ±σ: a bare number in a table cell is unreadable,
    and this one is a COUNT, so its denominator is what the unit was. "Yes · 4/8" is checkable;
    "Yes · 4" is a number the reader cannot place, and "Yes" alone is a claim with no evidence.

    LOOK-9 (QA 2026-09-26) took the WORD off: "Yes · 2/19" beside "Rarely · 1/19" was a verdict
    flipping at one lap (coaching.REACH_REPEAT_FRAC). The cell is the count and its sample, "2 of
    19", and nothing else — no word that can flip."""
    p = _panel(_rows(6), (900, 600))
    for r in range(p.table.rowCount()):
        text = p.table.item(r, _PANEL_COL_REACH).text()
        assert not any(w in text for w in ("Yes", "Rarely", "Never")), (
            "the reach cell states a count, not a verdict", r, text)
        num, _, den = text.removesuffix(" laps").removesuffix(" lap").partition(" of ")
        assert num.isdigit() and den.isdigit() and int(den) > 0, (
            "the reach cell must carry the count AND the sample it came out of", r, text)
    # An UNMEASURED row (no per-lap times behind it) states nothing rather than inventing a count.
    bare = coaching.Opportunity(cid=9, direction=1, time_lost=0.07, entry_dist=800.0,
                                reason=_reason(coaching.REASON_CONSISTENCY, sigma=0.24))
    p2 = _panel([bare], (900, 600))
    assert p2.table.item(0, _PANEL_COL_REACH).text() == "—", \
        p2.table.item(0, _PANEL_COL_REACH).text()
    print("test_reach_cell_never_states_a_count_without_its_denominator OK "
          f"({p.table.item(0, _PANEL_COL_REACH).text()!r}; unmeasured -> em-dash)")


# ------------------------------------------------------------------------------- L7
def test_the_braking_line_row_holds_it_and_names_the_laps_it_counted():
    """L7: the measured braking-direction line is the reason cell's second line, and the row grows
    to hold it at the app's own minimum page width, where it wraps most. Its hover counts the laps
    the rank test ran over as they are — clean laps that braked into the corner AND were matched on
    track there (since #339 `_brake_rows` drops the interpolated ones: MK_18_09 C2 counts 16 of the
    18 clean laps that braked into it) — and no row prints braking metres."""
    ok = coaching.Opportunity(cid=12, direction=1, time_lost=0.034, entry_dist=972.4,
                              reason=_reason(coaching.REASON_BRAKING), evidence=_evidence(1))
    other = coaching.Opportunity(cid=3, direction=-1, time_lost=0.030, entry_dist=300.0,
                                 reason=_reason(coaching.REASON_APEX), evidence=_evidence(0))
    dirs = {12: coaching.BrakeDirection(cid=12, n_laps=16, rho=-0.740, p=0.0011, family=12,
                                        p_holm=0.0132)}
    for size in (MIN_PANEL, (900, 600)):
        p = _panel([ok, other], size, directions=dirs)
        cell = p.table.item(0, _PANEL_COL_REASON)
        assert cell.text().endswith("\nBraking later went with quicker passes here (16 laps)"), \
            cell.text()
        assert "Braking" not in p.table.item(1, _PANEL_COL_REASON).text()
        # Tall enough for BOTH lines where the painter lays them out (L5-03's measure).
        avail, pad_v = _painter_text_rect(p.table, _PANEL_COL_REASON)
        need = p.table.fontMetrics().boundingRect(QRect(0, 0, avail, 0), Qt.TextWordWrap,
                                                  cell.text()).height() + pad_v
        assert p.table.rowHeight(0) >= need, (size, p.table.rowHeight(0), need)
        tip = cell.toolTip()
        assert "16 clean laps that braked into this corner and were matched on track" in tip, tip
        assert all(" m later" not in p.table.item(r, _PANEL_COL_REASON).text()
                   for r in range(p.table.rowCount()))
    print("test_the_braking_line_row_holds_it_and_names_the_laps_it_counted OK")


def test_the_grid_page_says_what_its_viewport_left_out():
    """LOOK-3 (QA 2026-09-26). At the owner's grid layout the page holds 3 rows, and on MK_18_09
    the other 8 corners the Coaching tab lists — C7's +0.25 s, his largest median loss against his
    best lap, among them — appeared only when the page was maximized. Nothing on the grid page
    said they existed. MK's shape: three ranked rows, eight the evidence gate did not rank."""
    import dataclasses
    rows = _rows(11)
    rows = rows[:3] + [dataclasses.replace(
        r, evidence=dataclasses.replace(r.evidence, abstain=coaching.ABSTAIN_SPREAD))
        for r in rows[3:]]
    grid = _panel(rows, (719, 330))
    shown = grid.table.rowCount()
    assert shown < len(rows), ("the fixture must leave rows out of the grid page", shown)
    lines = [lab.text() for lab in grid.findChildren(QLabel)
             if lab.isVisible() and "not ranked" in lab.text()]
    assert lines, "the grid page lists some corners and never says the rest are there"
    assert lines[0].startswith(f"{len(rows) - shown} more corners"), lines[0]
    assert "maximize" in lines[0], ("the line must name how to see them", lines[0])
    full = _panel(rows, (1432, 808))
    assert full.table.rowCount() == len(rows), full.table.rowCount()
    assert not any(lab.isVisible() and "not ranked" in lab.text()
                   for lab in full.findChildren(QLabel)), "every row is on screen: no line"
    print(f"test_the_grid_page_says_what_its_viewport_left_out OK ({lines[0]!r})")


def _run_all():
    test_the_grid_page_says_what_its_viewport_left_out()
    test_narrow_panel_spends_its_width_on_the_prose()
    test_wide_panel_keeps_the_reach_column()
    test_each_row_says_its_count_once_and_its_bar_names_its_statistic()
    test_reason_header_never_paints_clipped()
    test_every_header_carries_a_tooltip()
    test_page_fills_its_height_with_the_ranking()
    test_short_page_never_drops_below_the_shortlist()
    test_a_reason_row_is_tall_enough_for_where_the_glyphs_actually_land()
    test_the_theme_block_never_squeezes_out_the_ranking()
    test_the_default_window_shows_the_top_three_whole()
    test_the_shortlist_budget_settles_and_never_clips_a_row()
    test_every_header_sits_over_its_own_column()
    test_reach_cell_never_states_a_count_without_its_denominator()
    test_the_braking_line_row_holds_it_and_names_the_laps_it_counted()
    test_the_pages_jump_buttons_are_never_clipped()
    test_compare_sits_under_jump_where_its_column_does_not_fit()
    test_the_docked_pair_says_what_the_rows_say_and_fits_a_two_digit_corner()
    test_a_block_the_budget_folds_is_not_painted()
    test_the_pair_and_the_rows_actions_never_share_a_width()
    test_a_re_measured_list_is_never_folded_out_of_sight_by_the_pair()
    test_a_refresh_keeps_the_picked_row_or_says_it_went()
    test_a_page_with_no_ranked_row_has_no_pair()
    test_the_debrief_on_a_big_window_leads_with_the_finding_not_the_track()
    test_the_coaching_page_says_on_its_first_open_what_any_refresh_says()
    print("ALL COACHING PANEL LAYOUT TESTS OK")


def test_the_pages_jump_buttons_are_never_clipped():
    """§6.4, carried from the modal to the page that replaced it (R11): at the size the modal
    opened at, every amber Jump button was flat-cut on its right edge — `ResizeToContents` sizes a
    column from the cell widget's HINT and knows nothing about the inset the view then paints that
    widget inside, so a column of 89 px held an 88 px button placed 8 px in. The page's column is a
    fixed width with that inset on both sides (`OpportunitiesPanel._go_column_px`) — asking the
    painter on every resize, as the modal did once, would have added the inset again each pass.
    Without the inset this sweep fails at once: "row 0's Jump overhangs its cell by 9 px".

    The page shows the column only when it can afford it, so the risk is highest just past that
    threshold: swept from full-window down, every width that shows a Jump must show it whole."""
    from studio.coaching_panel import _PANEL_COL_GO

    p = _panel(_rows(9), (1432, 808))
    t = p.table
    seen = 0
    for w in range(1432, 640, -48):
        p.resize(w, 808)
        for _ in range(8):
            _APP.processEvents()
        if t.isColumnHidden(_PANEL_COL_GO):
            continue
        seen += 1
        vp = t.viewport().width()
        for r in range(t.rowCount()):
            holder = t.cellWidget(r, _PANEL_COL_GO)   # ActionCell: Jump, and a stacked Compare
            cell = t.visualRect(t.model().index(r, _PANEL_COL_GO))
            buttons = [("Jump", holder.jump)] + (
                [("Compare", holder.compare)] if holder.is_stacked() else [])
            for name, btn in buttons:
                right = holder.geometry().x() + btn.geometry().right() + 1
                over = right - (cell.right() + 1)
                assert over <= 0, f"width {w}: row {r}'s {name} overhangs its cell by {over} px"
                assert right <= vp, (
                    f"width {w}: row {r}'s {name} runs past the {vp} px viewport into the gutter")
    assert seen, "no width showed the Jump column: this sweep proves nothing"
    print(f"ok jump-clip: no Jump button crosses its cell at {seen} widths from 1432 px down")


def test_compare_sits_under_jump_where_its_column_does_not_fit():
    """cool/compare-at-corner: a row's Compare is wherever its Jump is. Where every row is tall
    enough (STACKED_ROW_PX: a reason wrapped to three lines) it is stacked under Jump in the Jump
    cell (ActionCell) — each button at least STACKED_BUTTON_MIN_PX tall, Compare below Jump, Jump
    first in the tab order, the row no taller than its reason makes it; where a row is shorter
    (one-line rows, full-window) it has its own column, which leaves the reason REASON_MIN_PX —
    never both. With no Jump (the default docked page), or rows too short to stack and no room for
    the column, the row is as before: no Compare. A stand-in session offers no typical pass, so each Compare is
    disabled and says why."""
    from studio import coaching_panel as cp

    # Every row with its braking-direction line, as the demo's C1 has one: rows of three wrapped
    # lines are what a docked page stacks in (since #600 a bare reason here is two lines or less).
    dirs = {c: coaching.BrakeDirection(cid=c, n_laps=16, rho=-0.740, p=0.0011, family=9,
                                       p_holm=0.0132) for c in range(1, 10)}
    p = _panel(_rows(9), (1432, 808), directions=dirs)
    t = p.table
    stacked_seen = column_seen = 0
    for w in range(1432, 480, -24):
        p.resize(w, 808)
        for _ in range(8):
            _APP.processEvents()
        go, col = (not t.isColumnHidden(cp._PANEL_COL_GO), not t.isColumnHidden(cp._PANEL_COL_CMP))
        if col:
            column_seen += 1
            assert go and t.columnWidth(cp._PANEL_COL_REASON) >= cp.REASON_MIN_PX - 24, (
                w, t.columnWidth(cp._PANEL_COL_REASON))
        for r in range(t.rowCount()):
            holder = t.cellWidget(r, cp._PANEL_COL_GO)
            assert not (holder.is_stacked() and (col or not go)), (w, r, go, col)
            if not holder.is_stacked():
                continue
            jump, cmp_ = holder.jump, holder.compare
            assert cmp_.isVisibleTo(t) and cmp_.text() == "Compare", (w, r)
            assert min(jump.height(), cmp_.height()) >= cp.STACKED_BUTTON_MIN_PX, (
                w, r, jump.height(), cmp_.height())
            assert jump.geometry().bottom() < cmp_.geometry().top(), (w, r)
            assert holder.height() <= t.rowHeight(r), (w, r, holder.height(), t.rowHeight(r))
            assert t.rowHeight(r) >= cp.STACKED_ROW_PX, (w, r, t.rowHeight(r))
            assert jump.nextInFocusChain() is cmp_, (w, r)
            assert cmp_.accessibleName() == f"Compare at C{r + 1}"
            assert not cmp_.isEnabled() and "No typical pass to compare" in cmp_.toolTip()
        stacked_seen += any(t.cellWidget(r, cp._PANEL_COL_GO).is_stacked()
                            for r in range(t.rowCount()))
    assert stacked_seen and column_seen, (stacked_seen, column_seen)
    print(f"ok compare: own column at {column_seen} widths, under Jump at {stacked_seen}")


# The docked page at 1280x800 on the demo, measured on the real window through 0.31.0: 498 x 364.
# It opens 508 px wide now (`central_view.LAP_COLUMN_MIN_W`, tests/test_lap_column_width.py); the
# checks here keep the narrower page, which every one of them finds harder to fit.
DOCKED_1280 = (498, 364)


def _focus_report(cids):
    """A focus list on `cids`, every verdict waiting on "Both dry?" (tests/test_plan_in_reach.py's
    fixture, on these corners)."""
    from studio import focus, session_record
    items = [focus.FocusItem(cid=c, direction=1, enter_frac=0.05 * i, exit_frac=0.05 * i + 0.02,
                             median_s=4.0, iqr_s=0.1, n_laps=36, time_lost=0.2, reason="",
                             reach="", fingerprint="GX0065", date="2026-08-30", lap_total=737.0,
                             verified=True, degraded=False, n_of=36)
             for i, c in enumerate(cids)]
    now = {"list_track": "Stadium", "track": "Stadium", "fingerprint": "GX0068",
           "date": "2026-09-19", "lap_total": 737.0, "verified": True, "degraded": False}
    sample = focus.CornerSample(median=4.0, iqr=0.1, n_laps=36, n_of=36)
    return focus.verdict(items, now, [sample] * len(items), session_record.empty_store())


def _verdict_report(cids):
    """A list re-measured on this session with a verdict for every corner: both sessions are
    recorded dry, so the gate lets each speak ("C12 — 0.30 s faster than 23 May …")."""
    from studio import focus, session_record
    store = session_record.empty_store()
    for fp in ("GX0060", "GX0062"):
        session_record.put(store, fp, {**session_record.blank_record(), "conditions": "dry",
                                       "air_temp_c": 18.0, "track_temp_c": 24.0,
                                       "tyre_set": "MG Yellow"})
    items = [focus.FocusItem(cid=c, direction=1, enter_frac=0.15, exit_frac=0.20, median_s=4.50,
                             iqr_s=0.05, n_laps=38, time_lost=0.22, reason=coaching.REASON_BRAKING,
                             reach=coaching.REACH_REPEAT, fingerprint="GX0060", date="2026-05-23",
                             lap_total=1059.2, verified=True, degraded=False) for c in cids]
    now = {"list_track": "Stadium", "track": "Stadium", "fingerprint": "GX0062",
           "date": "2026-05-24", "lap_total": 1066.2, "verified": True, "degraded": False}
    return focus.verdict(items, now, [focus.CornerSample(median=4.2, iqr=0.05, n_laps=65)]
                         * len(items), store)


def _next_tab(w):
    """The next widget Tab would visit after `w` (the focus chain holds containers too)."""
    nxt = w.nextInFocusChain()
    while not (nxt.focusPolicy() & Qt.TabFocus):
        nxt = nxt.nextInFocusChain()
    return nxt


def _two_digit_rows() -> list[coaching.Opportunity]:
    """Six rows whose corners are C12..C17, the second one abstained (not ranked)."""
    import dataclasses
    rows = [dataclasses.replace(r, cid=12 + i) for i, r in enumerate(_rows(6))]
    rows[1] = dataclasses.replace(rows[1], evidence=dataclasses.replace(
        rows[1].evidence, abstain=coaching.ABSTAIN_SPREAD))
    return rows


def test_the_docked_pair_says_what_the_rows_say_and_fits_a_two_digit_corner():
    """Wave 10, design 1A (owner-approved 2026-11-18): at the default docked width no row has its
    Jump or Compare, so the line under the header carries one pair, aimed at the selected row or
    else the top one, named for it. On main there is no pair (`jump_button` does not exist).

    Its Compare is off exactly where the row's is, with the row's own words: a stand-in session has
    no typical pass ("No typical pass to compare at C12: ...") and an abstained row is "not ranked".
    Jump always works. "Jump to C12" and "Compare C12" fit at 498 px beside the chip (the docked page
    through 0.31.0; it opens 508 px wide now, which only adds room), inside the page, in the order header -> chip -> Jump -> Compare -> table; and a track with no focus list
    gives the pair a line of its own with the top three rows still whole."""
    from studio.coaching_panel import _PANEL_COL_CMP, _PANEL_COL_GO

    rows = _two_digit_rows()
    p = _panel(rows, DOCKED_1280)
    t = p.table
    jump, cmp_ = p.jump_button, p.compare_button
    assert t.isColumnHidden(_PANEL_COL_GO), "the fixture must be a page with no row Jump"
    # No focus list (a dormant page): the pair's own line, the shortlist still whole.
    assert jump.isVisible() and cmp_.isVisible() and not p.focus_line.isVisible()
    assert _whole_rows(t) >= PANEL_TOP_N, (_whole_rows(t), t.viewport().height())
    own_line = p._focus_line_row.height()
    # With a list: the chip shares the line (the block keeps to it while the pair is up). This
    # list's line is the longest kind — three two-digit corners and a pending "Both dry?" — so it
    # elides into what the pair leaves it, and its hover carries it whole.
    p.set_focus_report(_focus_report((12, 13, 14)))
    for _ in range(6):
        _APP.processEvents()
    assert p.focus_block.isHidden() and p.focus_line.isVisible(), p.focus_line.text()
    whole = "Focus list: C12 · C13 · C14 — Both dry?"
    # Too long beside the pair: the corners go (the hover keeps them), the question stays.
    assert p.focus_line.text() == "Focus list — Both dry?" and whole in p.focus_line.toolTip(), (
        p.focus_line.text())
    assert p._focus_line_row.height() == own_line, "the chip's line is no taller for the pair"
    assert _whole_rows(t) >= PANEL_TOP_N
    assert not t.selectionModel().selectedRows(), "nothing is selected on the driver's behalf"
    assert (jump.text(), cmp_.text()) == ("Jump to C12", "Compare C12")
    assert (jump.accessibleName(), cmp_.accessibleName()) == ("Jump to C12", "Compare at C12")
    assert jump.property("variant") == "primary" and jump.isEnabled()
    # Fits: every label whole (no button under its own hint), inside the page, chip left of Jump.
    for b in (jump, cmp_):
        assert b.width() >= b.sizeHint().width(), (b.text(), b.width(), b.sizeHint().width())
    assert cmp_.geometry().right() < p.width(), (cmp_.geometry(), p.width())
    assert p.focus_line.geometry().right() < jump.geometry().left()
    spare = jump.geometry().left() - p.focus_line.geometry().right()
    # Tab order: chip -> Jump -> Compare -> the table they act on.
    assert [_next_tab(w) for w in (p.focus_line, jump, cmp_)] == [jump, cmp_, t]
    # The row's own Compare's state, row by row (its widget lives in a hidden column).
    for r in range(3):
        t.selectRow(r)
        _APP.processEvents()
        own = t.cellWidget(r, _PANEL_COL_CMP)
        cid = rows[r].cid
        assert (jump.text(), cmp_.text()) == (f"Jump to C{cid}", f"Compare C{cid}")
        assert not cmp_.isEnabled() and not own.isEnabled() and jump.isEnabled()
        assert cmp_.toolTip() == own.toolTip(), (cmp_.toolTip(), own.toolTip())
        assert ("not ranked" in cmp_.toolTip()) == (r == 1), cmp_.toolTip()
        got = []
        p.jump_requested.connect(lambda c, d, into=got: into.append((c, d)))
        jump.click()
        t.cellWidget(r, _PANEL_COL_GO).jump.click()
        assert got == [(cid, rows[r].entry_dist)] * 2, got
    print(f"ok docked pair: C12 fits with {spare} px spare at {DOCKED_1280}; own line "
          f"{own_line} px; Compare's off-state words are the row's")


def _two_states(p) -> list[str]:
    """Every widget of the page Qt reports hidden AND visible: laid out as absent, still painted."""
    from PySide6.QtWidgets import QWidget
    return [type(w).__name__ for w in p.findChildren(QWidget) if w.isHidden() and w.isVisible()]


def _folded(p, block) -> None:
    for _ in range(4):
        _APP.processEvents()
    assert block.isVisible() == (not block.isHidden()), (block.isVisible(), block.isHidden())
    assert not block.isVisible(), f"the {type(block).__name__} the budget folded is still painted"
    assert not _two_states(p), _two_states(p)


def test_a_block_the_budget_folds_is_not_painted():
    """W56: a budgeted block (focus list, theme, debrief lead) filled into a page ON SCREEN. The
    fill shows the whole block, that show resizes the table's viewport synchronously, and the
    Resize ran the height budget INSIDE the show: the budget hid the block, then the outer show
    finished on top of the hide. Qt then said the block was hidden (`isHidden`, which the
    docked-pair test above reads, and the layout gave it no room) and visible (`isVisible`:
    painted) — the focus headline over the chip that stands in for it, the theme's sentence over
    the table, after every start-line drag, Undo or Revert in the real window and never in a fresh
    one (its first fill is made off screen). Every fill goes through `_fill_block`; each block here
    is filled twice (the load's, then an edit's) at a size where the budget folds it."""
    p = _panel(_two_digit_rows(), DOCKED_1280)
    for _ in range(2):
        p.set_focus_report(_focus_report((12, 13, 14)))
        assert p.focus_line.isVisible(), "the chip carries the list on this page"
        _folded(p, p.focus_block)
    p = _panel(_rows(6), (420, 300))           # the theme yields to the shortlist here
    for _ in range(2):
        p.refresh()
        _folded(p, p.theme_block)
    p = _panel(_rows(6), (300, 220))           # and so does the debrief's lead
    for _ in range(2):
        p.set_debrief(True, "Best lap 0:45.018", [_rows(6)[0].cid], False)
        _folded(p, p.debrief_block)
    print("ok blocks: a fill on a visible page leaves a folded focus/theme/debrief block hidden")


# The pair's widths, the default docked width to past the stacked threshold, every one of them on
# every pull request: a glitch a few px wide between two sampled widths (512-514 planted,
# 2026-12-13) slipped a 10 px cut, which is the whole reason the sweep exists.
PAIR_WIDTHS = range(DOCKED_1280[0], 721)


def test_the_pair_and_the_rows_actions_never_share_a_width():
    """At every one of PAIR_WIDTHS: see `_pair_or_rows`."""
    def every(check):
        for w in PAIR_WIDTHS:
            check(w)
    _pair_or_rows(every)


def _pair_or_rows(sweep):
    """Swept pixel by pixel from the default docked width to past the stacked threshold: the
    pair is on screen exactly while no row's Jump is — never both (two ways to one action), never
    neither. The empty state has no pair. `sweep(check)` picks the widths."""
    from studio.coaching_panel import _PANEL_COL_GO

    dirs = {c: coaching.BrakeDirection(cid=c, n_laps=16, rho=-0.740, p=0.0011, family=9,
                                       p_holm=0.0132) for c in range(1, 10)}
    p = _panel(_rows(6), DOCKED_1280, directions=dirs)
    t = p.table
    seen = {True: 0, False: 0}

    def check(w):
        p.resize(w, 417)
        for _ in range(4):
            _APP.processEvents()
        pair, go = p.jump_button.isVisibleTo(p), not t.isColumnHidden(_PANEL_COL_GO)
        assert pair != go, (w, pair, go)
        assert p.compare_button.isVisibleTo(p) == pair
        seen[pair] += 1
        return pair
    sweep(check)
    assert seen[True] and seen[False], seen
    empty = OpportunitiesPanel(_Session([]))
    empty.resize(*DOCKED_1280)
    empty.show()
    _APP.processEvents()
    assert empty.body.currentIndex() == 1 and not empty.jump_button.isVisibleTo(empty)
    assert not empty._focus_line_row.isVisibleTo(empty)
    print(f"ok exclusive: pair at {seen[True]} widths, rows' Jump at {seen[False]}, never both")


def test_a_re_measured_list_is_never_folded_out_of_sight_by_the_pair():
    """Review of #609 (P2): the owner approved folding the focus list's PARAGRAPH to its chip
    beside the pair, never a verdict. A list re-measured on this session keeps its whole block,
    the pair on a line of its own, wherever the shortlist leaves room for all of it; where it does
    not, the chip says how many were re-measured. On the reviewed head the 1440x900 page (515 x
    418) showed a bare "Focus list: C12 · C13 · C14" over three verdicts nobody could see."""
    rows = _two_digit_rows()
    report = _verdict_report((12, 13, 14))
    assert report.n_verdicts == 3, report
    for size in (DOCKED_1280, (515, 418), (515, 760)):
        p = _panel(rows, size)
        p.set_focus_report(report)
        for _ in range(6):
            _APP.processEvents()
        t, fb = p.table, p.focus_block
        assert p.jump_button.isVisible() and _whole_rows(t) >= PANEL_TOP_N, (size, _whole_rows(t))
        whole_block = (fb.isVisible() and fb.headline.isVisible()
                       and all(lb.isVisible() for lb in fb.lines[:3]))
        chip = p.focus_line.text() if p.focus_line.isVisible() else ""
        assert whole_block or chip.endswith("3 of 3 re-measured"), (size, whole_block, chip)
        assert whole_block or "3 of 3 re-measured" in p.focus_line.toolTip(), size
        if whole_block:
            assert not p.focus_line.isVisible(), "the block and its line, never both"
            assert fb.geometry().bottom() < p._focus_line_row.geometry().top(), size
        if size == (515, 760):
            assert whole_block, "a page with the room shows the verdicts themselves"
        print(f"ok verdicts at {size}: {'whole block' if whole_block else repr(chip)}")


def test_a_refresh_keeps_the_picked_row_or_says_it_went():
    """Review of #609 (P3): a refresh (a unit toggle, a palette change, a re-segmentation) cleared
    the table's selection without a word, so the map kept C14 ringed while the pair re-aimed at
    C12. The picked row now survives a refresh while its corner is still on the page; when it is
    not, `corner_clicked(None)` says so and the pair aims back at the top row."""
    import dataclasses
    rows = _two_digit_rows()
    p = _panel(rows, DOCKED_1280)
    said = []
    p.corner_clicked.connect(said.append)
    p.table.selectRow(2)
    _APP.processEvents()
    assert said == [14] and p.jump_button.text() == "Jump to C14", (said, p.jump_button.text())
    p.refresh()
    for _ in range(4):
        _APP.processEvents()
    assert p._selected_cid() == 14 and p.jump_button.text() == "Jump to C14", p._selected_cid()
    assert said == [14], said
    kept = [r for r in rows if r.cid != 14]
    p.session._opps = dataclasses.replace(p.session._opps, rows=kept,
                                          theme=coaching.headline_theme(kept))
    p.refresh()
    for _ in range(4):
        _APP.processEvents()
    assert said == [14, None] and p._selected_cid() is None, said
    assert p.jump_button.text() == "Jump to C12", p.jump_button.text()
    print("ok refresh: the picked row kept, and its loss said once")


def test_a_page_with_no_ranked_row_has_no_pair():
    """Review of #609 (P3): rows listed but none ranked is no loss to act on — the design hides
    the pair there; it aimed at an unranked row."""
    import dataclasses
    rows = [dataclasses.replace(r, evidence=dataclasses.replace(
        r.evidence, abstain=coaching.ABSTAIN_SPREAD)) for r in _rows(6)]
    p = _panel(rows, DOCKED_1280)
    assert p.body.currentIndex() == 0 and p.table.rowCount() >= PANEL_TOP_N
    assert not p.jump_button.isVisibleTo(p) and not p.compare_button.isVisibleTo(p)
    print("ok no ranked row: no pair")


# The debrief on the demo's own session, measured on the real window at the sizes it was tuned at
# (the 1100x900 published still, docs/media/debrief.png, lays out as 1440x900 does: hero 487 px).
# (window) -> (hero px, first ranked row's top in page px), as main laid them out before the caps.
_DEBRIEF_TUNED = {(1280, 800): (387, 660), (1440, 900): (487, 760)}


def _debrief_geometry(win) -> dict:
    """The debrief page's measurements: hero height, the first ranked row's top, the table's
    width and left edge, and the gap between the row's sentence and the next column."""
    from PySide6.QtCore import QPoint
    p = win.view.opportunities
    t = p.table
    top = t.viewport().mapTo(p, QPoint(0, t.rowViewportPosition(0))).y()
    hdr = t.horizontalHeader()
    after = [c for c in range(_PANEL_COL_REASON + 1, t.columnCount()) if not t.isColumnHidden(c)]
    text_end = (hdr.sectionViewportPosition(_PANEL_COL_REASON)
                + t.fontMetrics().horizontalAdvance(t.item(0, _PANEL_COL_REASON).text()))
    return {"page": (p.width(), p.height()),
            "hero": p.hero.height() if p.hero.isVisible() else 0,
            "row_top": top, "table_x": t.mapTo(p, QPoint(0, 0)).x(), "table_w": t.width(),
            "gap": hdr.sectionViewportPosition(after[0]) - text_end if after else 0}


def test_the_debrief_on_a_big_window_leads_with_the_finding_not_the_track():
    """cool/debrief-on-a-big-window. Uncapped, the debrief grew with the window: at 2560x1400 the
    hero took 987 of the page's 1310 px (75 %), the "+0.36 s at C1" row — the page's finding — sat
    at 96 % of it, and that row ran 2552 px wide with ~1700 px of nothing between its sentence and
    its Median Δt bar. The hero now stops at HERO_MAX_PX and the content at DEBRIEF_COLUMN_MAX_PX,
    left-anchored; both sit above what 1280x800 and 1440x900 produce, which are pinned unchanged
    here. The caps are maximums, never margins: a margin is part of the layout's minimum and held
    the window at 2181 px wide once it had been 2560 (measured), so the window shrinks back here.

    59.0 %, not the 55 % first asked for: the blocks above the row are 1440x900's, byte for byte,
    and a hero short enough for 55 % at 1400 px tall would be shorter than 1440x900's own 487 px."""
    import tempfile

    # What a fixed wait this long would run, and no longer (tests/_qtwait.py): the resize's
    # layout passes and the hero's own settle timer, not the rest of the half-second asleep.
    from test_debrief_landing import _fresh_app_support, _open
    from test_debrief_landing import _settle as settle

    from studio import coaching_panel as cp
    from studio.app import StudioWindow
    from studio.dev import make_demo as md
    from studio.dev import synth_gopro as sg

    with tempfile.TemporaryDirectory(prefix="debrief_big_") as folder, _fresh_app_support():
        rec = sg.generate(os.path.join(folder, "rec"), md.DEMO_SEED, md.DEMO_LAPS, chapters=1,
                          origin=md.DEMO_ORIGIN, habit=md.DEMO_HABIT)
        win = StudioWindow([])
        win.resize(1440, 900)
        win.show()
        try:
            _open(win, rec.paths[0])
            assert win.view.is_debrief(), "the first open did not land on the debrief"
            seen = {}
            for size in ((1440, 900), (1280, 800), (2560, 1400), (1728, 1117)):
                win.resize(*size)
                settle(0.5)
                seen[size] = _debrief_geometry(win)
            big, tuned = seen[(2560, 1400)], seen[(1440, 900)]
            page_h = big["page"][1]
            assert big["row_top"] <= 0.60 * page_h, (
                f"the first ranked row starts at {big['row_top']} of a {page_h} px page "
                f"({100 * big['row_top'] / page_h:.1f} %), under a {big['hero']} px track")
            assert big["table_w"] <= cp.DEBRIEF_COLUMN_MAX_PX and big["table_x"] == 0, big
            assert big["gap"] <= tuned["gap"] + cp.DEBRIEF_COLUMN_MAX_PX - tuned["table_w"], (
                big["gap"], tuned["gap"])
            for size in ((2560, 1400), (1728, 1117)):
                assert seen[size]["hero"] <= cp.HERO_MAX_PX, (size, seen[size])
            # The tuned sizes: the caps do not bind, and the page is where it was.
            for size, (hero, row_top) in _DEBRIEF_TUNED.items():
                got = seen[size]
                assert (got["hero"], got["row_top"]) == (hero, row_top), (size, got)
                assert got["hero"] < cp.HERO_MAX_PX and got["page"][0] < cp.DEBRIEF_COLUMN_MAX_PX
                assert got["table_w"] == got["page"][0], (size, got)
            # A window that was 2560 wide shrinks back, and lays out as it did on the way up.
            win.resize(1280, 800)
            settle(0.5)
            assert (win.width(), win.height()) == (1280, 800), win.size()
            assert _debrief_geometry(win) == seen[(1280, 800)]
            print(f"ok the debrief on a big window: 2560x1400 hero {big['hero']} px, row at "
                  f"{100 * big['row_top'] / page_h:.1f} %, column {big['table_w']} px, "
                  f"gap {big['gap']} px; tuned sizes {_DEBRIEF_TUNED}")
        finally:
            win.close()
            win.deleteLater()
            _APP.processEvents()


def _coach_state(p) -> dict:
    """What the ordinary Coaching page shows: every block above the table, the line under the
    header, the rows and their heights, the hidden columns and what the table reserves."""
    t = p.table
    tb = p.theme_block
    return {"theme": (tb.isVisibleTo(p), tb.height(), tb.headline.text(),
                      tuple(a.isVisibleTo(p) for a in tb.actions)),
            "focus": (p.focus_block.isVisibleTo(p), p.focus_line.isVisibleTo(p),
                      p.focus_line.text(), p.jump_button.isVisibleTo(p)),
            "hint": (p.more_hint.isVisibleTo(p), p.more_hint.text()),
            "rows": tuple(t.rowHeight(r) for r in range(t.rowCount())),
            "hidden": tuple(t.isColumnHidden(c) for c in range(t.columnCount())),
            "shortlist_px": p._shortlist_px(), "page": (p.width(), p.height())}


def test_the_coaching_page_says_on_its_first_open_what_any_refresh_says():
    """cool/coaching-summary-first-open. On the demo at 1440x900 the page's first open hid its
    one-line theme ("All of the time on offer is…") and any later refresh showed it, same size,
    same three whole rows: what the page said depended on its history.

    Measured: the passes run while the page was OFF SCREEN (another tab current) asked the table's
    vertical scrollbar `isVisible()`, which is False for a bar that is taking its 12 px of a hidden
    widget; the reasons were wrapped 12 px too narrow (225 px for 237), the third row was pinned at
    73 px for 58, the shortlist reserve read 253 px for 238, and the theme had 15 px too few. The
    widths are now read from the table's own geometry (`_narrow_viewport_px`), on screen or not.

    So at each size, reached with the page hidden: its first show is the page's fixed point — a
    bare `_relayout()` changes nothing — and every top-three row is whole. 1440x900 is the size
    that fails without the fix. 1280x800 lays out the same on main and here, and the sentence hides
    there because the PAGE is short (363 px for 1440x900's 417), not because of the rows: forcing
    the shortlist reserve to 238 px still hides it (measured). It is here so a fix that always
    shows the sentence cannot pass."""
    import tempfile

    from test_debrief_landing import _fresh_app_support, _open
    from test_debrief_landing import _settle as settle

    from studio.app import StudioWindow
    from studio.dev import make_demo as md
    from studio.dev import synth_gopro as sg

    with tempfile.TemporaryDirectory(prefix="coach_first_") as folder, _fresh_app_support():
        rec = sg.generate(os.path.join(folder, "rec"), md.DEMO_SEED, md.DEMO_LAPS, chapters=1,
                          origin=md.DEMO_ORIGIN, habit=md.DEMO_HABIT)
        win = StudioWindow([])
        win.resize(1440, 900)
        win.show()
        try:
            _open(win, rec.paths[0])
            win._escape_out()
            v, p = win.view, win.view.opportunities
            v.select_lap_tab(0)
            settle(0.4)
            coach = next(i for i in range(v.tab_bar.count()) if v.tab_bar.tabText(i) == "Coaching")
            seen = {}
            for size in ((1440, 900), (1280, 800), (1728, 1117)):
                if (win.width(), win.height()) != size:
                    v.select_lap_tab(0)
                    win.resize(*size)
                    settle(0.4)
                v.tab_bar.setCurrentIndex(coach)
                settle(0.3)
                first = _coach_state(p)
                p._relayout()
                settle(0.2)
                assert _coach_state(p) == first, (size, first, _coach_state(p))
                assert _whole_rows(p.table) >= PANEL_TOP_N, (size, first)
                seen[size] = first
            for size, shown in (((1440, 900), True), ((1280, 800), False), ((1728, 1117), True)):
                assert seen[size]["theme"][0] is shown, (size, seen[size])
            assert seen[(1440, 900)]["theme"][2].startswith("All of the time on offer"), seen
            print("ok the coaching page's first open is its fixed point: theme "
                  f"{ {s: st['theme'][:2] for s, st in seen.items()} }, "
                  f"shortlist {[st['shortlist_px'] for st in seen.values()]} px")
        finally:
            win.close()
            win.deleteLater()
            _APP.processEvents()


if __name__ == "__main__":
    _run_all()
