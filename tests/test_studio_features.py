"""Pure-Python tests for the studio UI features F1–F5 (no pacer, no telemetry file, fast).

These exercise the load-bearing pure logic directly on synthetic data:
  * F1 — the numeric sort key of the lap-table cell (`_NumItem.__lt__`): times/splits sort by
    their underlying float, blanks/NaN sort last.
  * F3 — `Session.nearest_index_in_lap` / `nearest_time_in_lap`: the marker drag is constrained
    to ONE lap's points and clamped to its time window (built on a bare Session, no pacer).
  * F5 — per-sector session-best = the per-column MINIMUM split across valid laps (now
    `Session.session_best_splits`, hoisted from lap_table so the purple cells and the
    theoretical-best tile share one computation).
  * The Laps page's composition — a real offscreen LapTable on a fake session holds the lap grid
    and the excluded strip and NOTHING else: the SESSION-BESTS footer that used to cost the grid
    two lap rows moved to the Stats page (theoretical into SECTORS, rolling into PACE — see
    tests/test_stats.py), and this pins that it did not come back.
  * Auto-follow — `CentralView._follow_current_lap` (F7: moved off StudioWindow onto the
    session-scoped central view): the speed+delta charts switch to the playhead's lap (vs best)
    only on a lap-change EDGE; None (lead-in) HOLDS the last lap; the table re-select uses the
    programmatic (no-seek) path so it never fights playback.
  * F7 atomic CentralView swap — `StudioWindow._build_ui`: a reload disposes the OLD view (its
    VideoView.stop_all) BEFORE building + swapping in a fresh CentralView, the persistent ~30 Hz
    tick timer is created ONCE and REUSED across the swap (not duplicated), and the window chrome
    (_video_do) resolves to the NEW view's video — proven on a fake-CentralView window with no
    pacer / real panels.
Run: python tests/test_studio_features.py
"""
import faulthandler
import math
import os
import sys
from types import SimpleNamespace

import numpy as np

_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, _REPO)

# The bundled GoPro sample as an ABSOLUTE path. ctest runs this file from build/Release/tests, so
# the repo-RELATIVE studio.session.DEFAULT_SAMPLE would not resolve there — the load would fail
# and (pre-fix) hang the headless suite on the modal error dialog. Tests that load it use this.
# Required HERE, before any window exists: with an empty submodule the load failed, the window's
# modal error box waited forever offscreen, and CTest sat out its whole timeout (tests/_samples.py).
import _samples  # noqa: E402

_BUNDLED_SAMPLE = _samples.require("hero6.mp4")

# QTableWidgetItem needs a QApplication for _NumItem; create one offscreen.
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
from PySide6.QtWidgets import QApplication  # noqa: E402

_APP = QApplication.instance() or QApplication([])

from _synthetic import bare_session, odometer, seed_cols, seed_corner_basis  # noqa: E402

from studio import data_quality, gapfill, theme  # noqa: E402
from studio.lap_table import (  # noqa: E402
    BEST_SPLIT_TIP,
    NUM_ROLE,
    LapTable,
    _NumItem,
)


# --------------------------------------------------------------------- F1
def _item(num, text=""):
    it = _NumItem(text)
    it.setData(NUM_ROLE, num)
    return it


def test_numeric_sort_key_orders_by_value_not_text():
    """'1:08.408' (key 68.408) must sort BELOW '1:10.004' (key 70.004), unlike the lexical
    text order. The cell compares on the numeric key in NUM_ROLE."""
    fast = _item(68.408, "1:08.408")
    slow = _item(70.004, "1:10.004")
    assert fast < slow
    assert not (slow < fast)
    # A split "S2 9.9" vs "23.1": 9.9 < 23.1 even though "23.1" < "9.9" lexically.
    assert _item(9.9, "9.90") < _item(23.1, "23.10")
    print("test_numeric_sort_key_orders_by_value_not_text OK")


def test_numeric_sort_key_blanks_sort_last():
    """Blank/NaN-key cells (partial laps with fewer splits) sort to the bottom in BOTH
    directions — never above a real value. Qt reverses the `<` result for a descending column, so
    _NumItem flips the blank ordering to the active direction (_NumItem._descending) to keep blanks
    LAST either way; LapTable sets that flag before each sort."""
    _NumItem._descending = False  # ascending
    try:
        real = _item(12.3, "12.30")
        blank = _item(float("nan"), "")
        assert real < blank          # real before blank ascending
        assert not (blank < real)    # blank never sorts before a real value
        # Two blanks compare equal-ish (neither strictly less).
        assert not (_item(float("nan")) < _item(float("nan")))

        # DESCENDING: Qt reverses the comparator result, so for blanks to STILL land last the
        # comparator must report blank as the SMALLEST (blank < real True, real < blank False).
        _NumItem._descending = True
        assert blank < real, "descending: blank must compare as smallest so Qt's reversal puts it last"
        assert not (real < blank)
        assert not (_item(float("nan")) < _item(float("nan")))
    finally:
        _NumItem._descending = False
    print("test_numeric_sort_key_blanks_sort_last OK")


def test_lap_table_blanks_sort_last_both_directions_end_to_end():
    """End-to-end through a real QTableWidget + LapTable's sort path: a column with some blank
    (partial-lap) cells keeps the blanks at the BOTTOM whether the column is sorted ascending or
    descending. Drives the actual sortByColumn + _on_sorted re-sort, not just the comparator."""
    from PySide6.QtCore import Qt
    from PySide6.QtWidgets import QTableWidget

    from studio.lap_table import _NumItem

    tbl = QTableWidget(4, 1)
    tbl.setSortingEnabled(True)
    keys = [30.0, 10.0, float("nan"), 20.0]   # one blank among three real values
    for r, k in enumerate(keys):
        it = _NumItem("" if (isinstance(k, float) and math.isnan(k)) else f"{k:.1f}")
        it.setData(NUM_ROLE, k)
        tbl.setItem(r, 0, it)

    def keys_in_order():
        out = []
        for r in range(tbl.rowCount()):
            v = tbl.item(r, 0).data(NUM_ROLE)
            out.append("blank" if (v is None or (isinstance(v, float) and math.isnan(v)))
                       else round(float(v), 1))
        return out

    # Ascending: 10, 20, 30, blank-last.
    _NumItem._descending = False
    tbl.sortByColumn(0, Qt.AscendingOrder)
    asc = keys_in_order()
    assert asc == [10.0, 20.0, 30.0, "blank"], asc

    # Descending: 30, 20, 10, blank STILL last (not floated to the top).
    _NumItem._descending = True
    tbl.sortByColumn(0, Qt.DescendingOrder)
    desc = keys_in_order()
    assert desc == [30.0, 20.0, 10.0, "blank"], desc
    _NumItem._descending = False
    print("test_lap_table_blanks_sort_last_both_directions_end_to_end OK")


# --------------------------------------------------------------------- F5
def _session_with_splits(splits, n_lines):
    """A bare Session whose `lap_sector_splits` is stubbed per lap and whose sector-line
    count is `n_lines` — the read surface `session_best_splits` touches (plus the seeded
    valid-lap memo), so the hoisted per-column-min runs with no pacer."""
    s = bare_session(valid=sorted(splits))
    s.lap_sector_splits = lambda lid: splits[lid]
    s.laps = SimpleNamespace(sectors=SimpleNamespace(sector_lines=[object()] * n_lines))
    # `theoretical_best` is the corner-partition ideal now, so it resolves best_lap_id -> the
    # `_best_cache` memo slot. Session.__init__ always sets it (session.py:171); bare_session
    # only seeds it for a non-None best, so seed the "no best lap" value explicitly.
    s._best_cache = None
    # session_best_splits now excludes GPS-dropout laps (A1), so it reads each lap's trace via
    # lap_has_dropout -> seed a trivial steady (dropout-free) trace per lap so all stay candidates.
    steady_t = np.arange(20) * 0.1
    steady_d = np.linspace(0.0, 100.0, 20)
    for lid in splits:
        seed_cols(s, lid, steady_t, steady_d)
    return s


def test_best_split_per_sector_is_column_min():
    """The purple per-sector session-best (`Session.session_best_splits`) is the per-column
    MINIMUM across valid laps, computed independently per column; a no-data column → None."""
    splits = {
        0: [34.5, 11.0, 22.9],
        1: [34.2, 10.6, 23.1],  # min S1 (34.2) and min S2 (10.6) here
        2: [35.0, 11.2, 22.6],  # min S3 (22.6) here
        3: [34.9],              # partial lap: only S1 present
    }
    s = _session_with_splits(splits, n_lines=2)  # 2 sector lines -> 3 columns
    best = s.session_best_splits()
    assert best == [34.2, 10.6, 22.6], best
    # No-data columns -> None. (theoretical_best no longer sums these columns — it is the
    # corner-partition ideal; with no corner basis on this fixture it is None either way.)
    s2 = _session_with_splits({0: []}, n_lines=1)
    assert s2.session_best_splits() == [None, None]
    assert s2.theoretical_best() is None
    print("test_best_split_per_sector_is_column_min OK")


# -------------------------------------- the LapTable read surface + the purple session bests
class _FakeLapSession:
    """The full read surface LapTable touches, with adjustable summary values so a refresh()
    after a (simulated) timing-line move re-reads them. 1 sector line -> 2 S-columns;
    lap 1 is the best lap; the seeded splits make the per-column minima [33.8, 34.4].

    theoretical_best / best_rolling_lap stay on the fake because they are part of the session
    contract the export + Stats page read — the LapTable itself no longer displays them (they
    moved to Stats ▸ SECTORS / ▸ PACE; see tests/test_stats.py)."""

    # Verified timing (a detected/confirmed track) so the purple-best assertions below
    # read the authoritative styling, not the provisional muting (see test_lap_table_provisional_*).
    timing_verified = True
    # High data-quality by default (GPS9 true clock, no dropped fixes) — the orthogonal timing-
    # ACCURACY axis the table reads (Session.timing_quality.degraded); not degraded => no estimated
    # muting, so these fakes render exactly as a normal GPS9 recording.
    timing_quality = data_quality.TimingQuality()

    def __init__(self):
        self.splits = {0: [33.8, 36.2], 1: [34.0, 34.4], 2: [35.5, 35.7]}
        self.theo = 68.2     # = 33.8 + 34.4 (sum of the per-column minima)
        self.rolling = 68.3  # theoretical <= rolling <= best lap (68.4)

    def lap_rows(self):
        return [{"idx": 0, "time": 70.0, "dist": 1001.0, "entry": 51.0},
                {"idx": 1, "time": 68.4, "dist": 998.0, "entry": 52.5},
                {"idx": 2, "time": 71.2, "dist": 1003.0, "entry": 49.0}]

    def sector_count(self):
        return 1

    def lap_sector_splits(self, lap_id):
        return self.splits[lap_id]

    def session_best_splits(self):
        return [min(sp[i] for sp in self.splits.values()) for i in range(2)]

    def theoretical_best(self):
        return self.theo

    def best_rolling_lap(self):
        return self.rolling

    def best_lap_id(self):
        return 1

    def dropout_lap_ids(self):
        return set()


def test_laps_page_is_grid_finder_and_excluded_strip_only():
    """The Laps page carries the lap grid, the slow-lap finder (hidden without a ▼ cue row) and
    the excluded strip — nothing else.

    It used to end in a SESSION-BESTS footer (theoretical best / best rolling) that cost the grid
    63px — two lap rows — on every recording, with no collapse and no View toggle. Both numbers now
    live on the Stats page beside the data they come from (theoretical inside SECTORS, whose bests
    it sums; rolling in PACE) — see tests/test_stats.py. This pins that they did not come back, and
    that the purple per-sector contract the table DOES own is untouched."""
    from PySide6.QtWidgets import QLabel

    sess = _FakeLapSession()
    table = LapTable(sess)
    assert table.table.rowCount() == 3
    # Three children in the page layout: the table/empty-state stack, the slow-lap finder, then
    # the excluded strip. The finder is the one footer allowed back, because it costs nothing on a
    # recording without a ▼ cue row (this one has none): hidden, it takes no pixel of the grid.
    lay = table.layout()
    assert lay.count() == 3, [lay.itemAt(i).widget() for i in range(lay.count())]
    assert lay.itemAt(0).widget() is table._stack
    assert lay.itemAt(1).widget() is table._slow_finder and table._slow_finder.isHidden()
    # No stray "SESSION BESTS" caption, and no footer attributes to render one from.
    labels = [w.text() for w in table.findChildren(QLabel)]
    assert not any("SESSION BESTS" in t for t in labels), labels
    for gone in ("_build_footer", "_refresh_footer", "_footer_values", "_footer_tiles"):
        assert not hasattr(table, gone), f"{gone} must not survive the move to Stats"
    # The purple-cell target the table paints is still the session's own accessor.
    assert table._best_split == sess.session_best_splits()
    # And the fake's numbers respect the sandwich the real session guarantees.
    assert sess.theoretical_best() <= sess.best_rolling_lap() <= 68.4
    print("test_laps_page_is_grid_finder_and_excluded_strip_only OK")


# ------------------------------------- L3: multi-select cap (no silent chart truncation)
class _ManyLapSession:
    """A minimal LapTable read surface with N laps, each with a distinct lap_time so the L3 cap
    can pick the fastest MAX_COMPARE_LAPS. lap i has time 60+i, dist ~1000, entry ~50."""

    timing_verified = True
    timing_quality = data_quality.TimingQuality()

    def __init__(self, n):
        self.n = n

    def lap_rows(self):
        return [{"idx": i, "time": 60.0 + i, "dist": 1000.0, "entry": 50.0}
                for i in range(self.n)]

    def lap_time(self, lid):
        return 60.0 + lid

    def sector_count(self):
        return 0

    def lap_sector_splits(self, lap_id):
        return []

    def session_best_splits(self):
        return []

    def theoretical_best(self):
        return None

    def best_rolling_lap(self):
        return None

    def best_lap_id(self):
        return 0

    def dropout_lap_ids(self):
        return set()


def test_lap_table_caps_multiselect_to_fastest_no_silent_truncation():
    """L3: selecting more laps than can legibly overlay (past MAX_COMPARE_LAPS) is TRIMMED to the
    fastest MAX_COMPARE_LAPS — and the trim is VISIBLE (the excess rows deselect) and the emitted
    signal carries exactly the capped set, never a silent chart-side drop. Under the cap passes
    through unchanged."""
    from studio.lap_table import MAX_COMPARE_LAPS, LapTable

    sess = _ManyLapSession(n=19)  # the D24-scale count that used to overflow the legend past ~13
    table = LapTable(sess)

    # The pure cap: an over-large set trims to the fastest MAX_COMPARE_LAPS (lowest lap_time).
    over = list(range(19))
    capped = table._capped_selection(over)
    assert len(capped) == MAX_COMPARE_LAPS, capped
    assert capped == list(range(MAX_COMPARE_LAPS)), capped  # laps 0..5 = the fastest (times 60..65)
    # A shuffled over-large set still keeps the fastest MAX_COMPARE_LAPS (not just the first N seen).
    # Times are 60+id, so the 6 fastest of these ten ids are {0,1,2,3,7,14} (returned sorted).
    assert table._capped_selection([18, 3, 17, 2, 16, 1, 15, 0, 14, 7]) == [0, 1, 2, 3, 7, 14], \
        "cap must keep the FASTEST laps, not a head slice"
    # At/under the cap: unchanged (no churn).
    assert table._capped_selection([2, 5, 9]) == [2, 5, 9]
    assert table._capped_selection(list(range(MAX_COMPARE_LAPS))) == list(range(MAX_COMPARE_LAPS))

    # End-to-end through _on_selection: an over-large selection emits the CAPPED set (no silent drop)
    # and visibly re-applies it in the table. select() puts all 19 rows into the model selection.
    emitted = []
    table.laps_selected.connect(lambda ids: emitted.append(list(ids)))
    table.select(list(range(19)))
    assert table.selected_lap_ids() == list(range(19)), "sanity: all 19 rows model-selected pre-cap"
    table._on_selection()  # select() blocks signals, so drive the handler as a real selection would
    assert emitted and emitted[-1] == list(range(MAX_COMPARE_LAPS)), emitted
    # The trim is VISIBLE: exactly MAX_COMPARE_LAPS rows stay selected (no silent chart-side drop).
    assert table.selected_lap_ids() == list(range(MAX_COMPARE_LAPS)), table.selected_lap_ids()
    print("test_lap_table_caps_multiselect_to_fastest_no_silent_truncation OK")


def test_u2_capped_selection_says_which_laps_it_kept():
    """U2(c): the trim above deselected rows and said nothing — measured in the real StudioWindow on
    both D24 recordings, Select All over 38 / 65 laps kept 6 and the status bar did not change. The
    table now emits ONE notice naming the cap, the requested count and the kept laps by their
    DISPLAYED (1-based) numbers; a selection under the cap says nothing."""
    from studio.lap_table import MAX_COMPARE_LAPS, LapTable

    table = LapTable(_ManyLapSession(n=19))
    notices = []
    table.selection_capped.connect(notices.append)
    table.select([2, 5, 9])
    table._on_selection()
    assert notices == [], notices
    # ids {0,1,2,3,7,14} are the fastest six (time = 60 + id); shown as laps 1, 2, 3, 4, 8, 15.
    table.select([18, 3, 17, 2, 16, 1, 15, 0, 14, 7])
    table._on_selection()
    assert len(notices) == 1, notices
    msg = notices[0]
    assert f"at most {MAX_COMPARE_LAPS} laps" in msg, msg
    assert "the 6 fastest of 10 selected" in msg, msg
    assert msg.endswith("laps 1, 2, 3, 4, 8, 15"), msg
    print("test_u2_capped_selection_says_which_laps_it_kept OK")


# ------------------------------------- timing-trust: provisional lap-table treatment
class _TrustSession(_FakeLapSession):
    """A lap session whose timing-trust is togglable, to drive LapTable's provisional vs
    verified rendering (the rest of the read surface is _FakeLapSession's)."""

    def __init__(self, verified):
        super().__init__()
        self.timing_verified = verified


def _time_col_items(table):
    """Every Time-column cell (col 1) across the rows."""
    return [table.table.item(r, 1) for r in range(table.table.rowCount())]


def _sector_col_items(table):
    """Every S-split cell (cols after the base COLUMNS) across the rows."""
    from studio.lap_table import COLUMNS
    n = table._n_split_cols()
    return [table.table.item(r, COLUMNS.__len__() + i)
            for r in range(table.table.rowCount()) for i in range(n)]


def _any_purple_or_green(table):
    """True if ANY cell is painted the best-sector purple or the best-lap green (the 'best'
    authority cues that must vanish on provisional timing)."""
    purple = theme.C.best.upper()
    green = theme.C.ahead.upper()
    for r in range(table.table.rowCount()):
        for c in range(table.table.columnCount()):
            it = table.table.item(r, c)
            if it is not None and it.foreground().color().name().upper() in (purple, green):
                return True
    return False


def test_lap_table_provisional_mutes_times_and_drops_bests():
    """PROVISIONAL timing (timing_verified False): EVERY start-line-derived cell is muted (italic +
    the dimmed provisional colour) with the 'Provisional' tooltip, and NEITHER the purple
    session-best splits NOR the green best-lap are painted — a 'best' on an arbitrary start line is
    meaningless.

    QA L3-02 widened this from Time+S-splits alone: Dist is the distance BETWEEN crossings and Entry
    the speed AT one, so moving the line moves both. This test used to assert Dist stayed at
    BASE_COLOR, which is exactly the contradiction the sweep filed (the kept laps read 200-204m
    against 534-543m for the excluded ones, off the same odometer, at full confidence). Only the Lap
    NUMBER — which the line cannot move — stays normal."""
    from studio.lap_table import BASE_COLOR, PROVISIONAL_TOOLTIP

    table = LapTable(_TrustSession(verified=False))
    prov = theme.PROVISIONAL_COLOR.upper()
    real = table._n_real_cols()
    for c in range(1, real):
        for r in range(table.table.rowCount()):
            it = table.table.item(r, c)
            name = table.table.horizontalHeaderItem(c).text()
            assert it.foreground().color().name().upper() == prov, f"{name} cell must be muted"
            assert it.font().italic(), f"{name} cell must be italic (provisional)"
            assert it.toolTip() == PROVISIONAL_TOOLTIP, (name, it.toolTip())
    # No purple-best / green-best authority anywhere.
    assert not _any_purple_or_green(table), "provisional timing must paint no purple/green bests"
    # The Lap number is the one column the start line does not place.
    lap = table.table.item(0, 0)
    assert lap.foreground().color().name().upper() == BASE_COLOR.name().upper()
    assert not lap.font().italic()
    print("test_lap_table_provisional_mutes_times_and_drops_bests OK")


def test_lap_table_verified_restores_bests_and_unmutes():
    """VERIFIED timing renders exactly as before the trust surface: the purple per-sector best +
    green best lap ARE painted, the Time/S cells are NOT italic and carry no provisional tooltip,
    This is the behaviour-preserving Verified
    path; flipping a provisional table to Verified (a confirmed drag) restores it live."""
    # Start Provisional, then flip to Verified and refresh — mirrors a confirming drag.
    sess = _TrustSession(verified=False)
    table = LapTable(sess)
    assert not _any_purple_or_green(table)  # provisional: no bests
    sess.timing_verified = True
    table.refresh()

    # Purple best-sector cells reappear (the per-column minima [33.8, 34.4]).
    assert _any_purple_or_green(table), "verified timing must restore the best highlights"
    # Time + sector cells un-muted: not italic, no trust tooltip. A session-best split cell DOES
    # carry the ★ legend (QA IA-07 — the mark is meaningless without it), which is the one string
    # allowed here; nothing may claim the timing is provisional or estimated.
    for it in _time_col_items(table) + _sector_col_items(table):
        assert not it.font().italic(), "verified timing cell must not be italic"
        assert it.toolTip() in ("", BEST_SPLIT_TIP), it.toolTip()
    print("test_lap_table_verified_restores_bests_and_unmutes OK")


# ------------------------------------- data quality: degraded-clock estimated treatment
class _DegradedClockSession(_FakeLapSession):
    """A VERIFIED (trusted start line) session whose timing ACCURACY is degraded — a media-clock
    fallback (older GPS5 camera). Drives LapTable's estimated-timing treatment: the timing cells
    mute like provisional, but the bests are NOT suppressed (the start line is trusted, so the bests
    stay valid relative to each other; only the absolute timing accuracy is an estimate)."""

    def __init__(self):
        super().__init__()
        self.timing_quality = data_quality.TimingQuality(
            clock=data_quality.MEDIA_CLOCK_FALLBACK)


def test_lap_table_degraded_clock_mutes_times_but_keeps_bests():
    """DATA-QUALITY degraded (media-clock fallback) on a VERIFIED table: the NON-best Time cells are
    muted (italic + the dimmed colour) with the estimated-timing tooltip —
    BUT, unlike provisional timing, the best authority cues are PRESERVED (purple per-sector best /
    green best lap still painted), because the start line is trusted. This is the orthogonal axis to
    test_lap_table_provisional_* (which DROPS the bests).

    M1: the BEST lap's Time cell keeps its best-lap GREEN even under degraded (is_best wins the colour
    over the estimated muting) — otherwise the one cell answering "which lap was fastest" reads like
    every other row. It stays italic + carries the estimated tooltip so the accuracy cue survives."""
    from studio.lap_table import estimated_timing_tooltip

    sess = _DegradedClockSession()
    table = LapTable(sess)
    tip = estimated_timing_tooltip(sess.timing_quality)
    prov = theme.PROVISIONAL_COLOR.upper()
    green = theme.best_lap_colour().upper()
    best_lap = sess.best_lap_id()
    # Every Time cell is italic + carries the estimated tooltip (the accuracy cue), best or not.
    for r, it in enumerate(_time_col_items(table)):
        lap_id = table._lap_id(r)
        assert it.font().italic(), "degraded time cell must be italic (estimated)"
        assert it.toolTip() == tip, it.toolTip()
        if lap_id == best_lap:
            # M1: best lap's Time cell keeps green (not muted grey) so it's still identifiable.
            assert it.foreground().color().name().upper() == green, "best Time cell must stay green"
        else:
            assert it.foreground().color().name().upper() == prov, "degraded time cell must be muted"
    # The bests are KEPT (the key difference from provisional): purple/green still present.
    assert _any_purple_or_green(table), "degraded (but verified) timing must keep the best highlights"
    print("test_lap_table_degraded_clock_mutes_times_but_keeps_bests OK")


# ------------------------------------------------ E1: zero-valid-lap empty states
class _FakeEmptySession:
    """A loaded session that reports ZERO valid laps (short clip / no GPS lock). Exposes only the
    read surface LapTable.refresh() touches; lap_rows() is [] so every per-lap accessor is unused."""

    timing_verified = True  # part of the read surface; no rows to mute anyway
    timing_quality = data_quality.TimingQuality()  # high-quality default (.degraded is read)

    def lap_rows(self):
        return []

    def sector_count(self):
        return 0

    def session_best_splits(self):
        return [None]  # one entry (sector_count()+1); unused with 0 split columns

    def theoretical_best(self):
        return None

    def best_rolling_lap(self):
        return None

    def best_lap_id(self):
        return None

    def dropout_lap_ids(self):
        return set()


def test_lap_table_shows_empty_state_when_no_laps():
    """E1: a recording with zero valid laps must NOT render a blank grid. refresh() flips the
    stacked widget to the centred, dimmed empty-state placeholder (index 1, the EmptyState role)
    and the table holds zero rows — an explained state, not a broken-looking app. A subsequent
    refresh with rows flips back (index 0)."""
    table = LapTable(_FakeEmptySession())
    assert table.table.rowCount() == 0
    assert table._stack.currentIndex() == 1, "lap table must show the empty state, not the grid"
    assert table._empty.objectName() == "EmptyState"   # widgets.EmptyState, the one object
    assert table._empty.text(), "empty-state placeholder must carry a message"

    # And with laps it flips BACK to the table (no sticky empty state).
    table.session = _FakeLapSession()
    table.refresh()
    assert table._stack.currentIndex() == 0
    assert table.table.rowCount() == 3
    print("test_lap_table_shows_empty_state_when_no_laps OK")


def test_plots_view_shows_empty_state_when_no_laps():
    """E1: with no laps to plot, PlotsView.refresh() shows the centred empty-state placeholder
    (stack index 1) instead of leaving blank axes; with data it shows the charts (index 0)."""
    from studio.plots_view import PlotsView

    class _Sess:
        def __init__(self, has_laps):
            self._has = has_laps

        def has_reference(self):
            return False

        def best_lap_id(self):
            return 0 if self._has else None

        def delta(self, ids, x_mode):
            # Mirror Session.delta: a falsy result (no baseline / no laps) means nothing to plot.
            if not self._has:
                return None
            best, n = 0, 5
            xs = np.linspace(0, 100, n)
            return best, {0: (xs, xs)}, {0: (xs, xs * 0.0)}

        def lap_time(self, lid):  # used by the curve legend on the has-laps path
            return 60.0

        def lap_window(self, lid):
            return None

        def delta_to_ideal(self, ids, x_mode="distance"):
            return None  # P7: no ideal here → the Δ chart keeps its Δ-to-best baseline

        def ideal_delta_to_best(self, x_mode="distance"):
            return None  # the OVERLAY's accessor; the toggle's enablement reads it too

        def ideal_donor_lap_id(self):
            return None  # plots_view reads this on every plotted refresh

    pv = PlotsView(_Sess(has_laps=False))
    pv.refresh()
    assert pv._stack.currentIndex() == 1, "plots must show the empty state with no laps"
    assert pv._empty.objectName() == "EmptyState"      # widgets.EmptyState, the one object
    assert pv._empty.text(), "empty-state placeholder must carry a message"

    # With data it shows the charts panel (index 0), not the placeholder.
    pv2 = PlotsView(_Sess(has_laps=True))
    pv2.refresh()
    assert pv2._stack.currentIndex() == 0
    print("test_plots_view_shows_empty_state_when_no_laps OK")


def test_plots_view_ideal_toggle_adds_labeled_curve():
    """D1: the ideal-lap toggle is OFF by default (no ideal curve, hidden Δ legend); turning it
    on draws ONE extra dashed curve on the Δ plot + reveals the synthetic-labeled legend, and
    turning it off removes it again. Honors both x-modes (it asks the session per mode)."""
    from studio.plots_view import PlotsView

    class _Sess:
        def __init__(self):
            self.ideal_modes = []  # records the x_mode each ideal_delta_to_best call sees

        def has_reference(self):
            return False

        def best_lap_id(self):
            return 0

        def delta(self, ids, x_mode):
            xs = np.linspace(0, 100, 5)
            return 0, {0: (xs, xs)}, {0: (xs, xs * 0.0)}

        def ideal_delta_to_best(self, x_mode="distance"):
            self.ideal_modes.append(x_mode)
            xs = np.linspace(0, 100, 5)
            return xs, xs * -0.01  # ≤ 0, the ideal-vs-best shape

        def delta_to_ideal(self, ids, x_mode="distance"):
            return None  # P7: this test pins the D1 OVERLAY, so keep the Δ-to-best baseline

        def ideal_donor_lap_id(self):
            return None  # a stitched ideal — the overlay has a real curve to draw

        def lap_time(self, lid):
            return 60.0

        def lap_window(self, lid):
            return None

    sess = _Sess()
    pv = PlotsView(sess)
    pv.set_laps([0])
    base_curves = len(pv._curves)
    assert not pv._show_ideal and not pv._delta_legend.isVisible()  # off by default

    pv.ideal_btn.setChecked(True)  # toggled() → _on_ideal_toggled → refresh
    assert pv._show_ideal
    assert len(pv._curves) == base_curves + 1, "ideal toggle must add exactly one curve"
    assert pv._delta_legend.isVisible(), "ideal legend must reveal when on"
    assert sess.ideal_modes[-1] == "distance"

    # Time mode must also query the ideal (honors both x-modes).
    pv.x_mode_combo.setCurrentIndex(1)
    assert sess.ideal_modes[-1] == "time"

    pv.ideal_btn.setChecked(False)  # back off → curve gone, legend hidden
    assert not pv._show_ideal
    assert len(pv._curves) == base_curves
    assert not pv._delta_legend.isVisible()
    print("test_plots_view_ideal_toggle_adds_labeled_curve OK")


def _ideal_chart_session():
    """A REAL (bare) Session with three seeded laps, driving the REAL delta / ideal-lap math.

    Lap 0 is the session best; lap 1 is slower overall but covers the first half FASTER, so it wins
    the early segments of the corner partition and the stitched ideal comes out strictly faster
    than lap 0 — i.e. lap 0's Δ-to-ideal is a genuine non-zero curve while its Δ-to-best is
    identically 0."""
    specs = {  # lap_id: (n, dt, t0, total_dist, speed profile over u ∈ [0, π])
        0: (200, 0.10, 100.0, 1000.0, None),                                  # the best lap
        1: (200, 0.11, 400.0, 1000.0, lambda u: 1.0 + 3.0 * np.cos(u / 2) ** 2),  # fast start
        2: (200, 0.13, 700.0, 1000.0, None),                                  # a slow lap
    }
    laps = {lid: odometer(n, dt, t0, total, prof)
            for lid, (n, dt, t0, total, prof) in specs.items()}
    s = bare_session(laps=laps, best=0, valid=list(laps))
    s._cols_cache = {}
    for lid, (times, dists) in laps.items():
        seed_cols(s, lid, times, dists)
    times_by_lap = {lid: laps[lid][0] for lid in laps}
    # The only pacer-backed reads the charts make (lap count / time / window) — the rest of the
    # Δ math runs on the seeded arrays through the REAL Session methods.
    s.laps = SimpleNamespace(
        laps_count=lambda: len(laps),
        lap_time=lambda i: float(times_by_lap[i][-1] - times_by_lap[i][0]),
        start_timestamp=lambda i: float(times_by_lap[i][0]),
        sectors=SimpleNamespace(sector_lines=[]),
    )
    # The ideal lap is the CORNER/STRAIGHT partition composite, so a session with no detected
    # corner has no ideal at all. seed_cols lays every lap out straight (ys = 0), so seed the
    # basis explicitly — everything downstream of it (projection, the spatial alignment, the
    # segment-sum assertion) is the real code.
    seed_corner_basis(s)
    return s


def test_plots_view_best_only_selection_plots_delta_to_ideal():
    """P7: selecting ONLY the best lap used to leave the lower chart a flat zero line (a lap's Δ
    against itself). It now re-references that curve to the SYNTHETIC ideal-lap envelope, and says
    so on BOTH the y-axis and the legend. A second selected lap reverts to Δ-to-best; a session
    with no ideal envelope falls back silently. Presentation only — the plotted values are exactly
    the session's own delta_to_ideal / delta output."""
    from studio.plots_view import DELTA_LABEL_BEST, DELTA_LABEL_IDEAL, PlotsView

    sess = _ideal_chart_session()
    best = sess.best_lap_id()
    y_axis = lambda pv: pv.p_delta.getAxis("left").labelText  # noqa: E731
    legend_texts = lambda pv: [lbl.text for _s, lbl in pv._delta_legend.items]  # noqa: E731

    pv = PlotsView(sess)
    pv.set_laps([best])
    assert pv._delta_ideal_mode, "a best-lap-only selection must switch the Δ chart to the ideal"
    assert y_axis(pv) == DELTA_LABEL_IDEAL, y_axis(pv)
    assert pv._delta_legend.isVisible(), "ideal mode must name its baseline in the legend"
    assert any("ideal" in t.lower() for t in legend_texts(pv)), legend_texts(pv)
    # The drawn curve IS session.delta_to_ideal — not a flat line, and not new math.
    (lid, xs, ys), = pv._delta_curves
    want = sess.delta_to_ideal([best])[best]
    assert lid == best
    assert np.array_equal(xs, want[0]) and np.array_equal(ys, want[1])
    assert not np.allclose(ys, 0.0), "the whole point: the lower chart is no longer flat zero"

    # A second lap reverts to the normal Δ-to-best baseline (axis + legend back to normal).
    pv.set_laps([best, 2])
    assert not pv._delta_ideal_mode
    assert y_axis(pv) == DELTA_LABEL_BEST, y_axis(pv)
    assert not pv._delta_legend.isVisible() and legend_texts(pv) == []
    _b, _speed, delta = sess.delta([best, 2])
    drawn = {i: (x, y) for i, x, y in pv._delta_curves}
    assert np.array_equal(drawn[2][1], delta[2][1])
    assert np.allclose(drawn[best][1], 0.0), "the best lap's Δ to itself stays zero in normal mode"

    # No ideal envelope (too few clean laps) -> silent fallback to today's behaviour.
    sess.delta_to_ideal = lambda ids, x_mode="distance": None
    pv.set_laps([best])
    assert not pv._delta_ideal_mode and y_axis(pv) == DELTA_LABEL_BEST
    print("test_plots_view_best_only_selection_plots_delta_to_ideal OK")


def test_plots_view_hides_pyqtgraph_hover_chrome():
    """P3: neither chart shows pyqtgraph's own chrome — the little "A" auto-range button (which
    appears on hover precisely because refresh() FREEZES the range) or the right-click plot menu.
    Mouse pan/zoom stays enabled: that interaction is intentional on these charts."""
    from studio.plots_view import PlotsView

    pv = PlotsView(_ideal_chart_session())
    pv.set_laps([0])
    for plot, which in ((pv.p_speed, "speed"), (pv.p_delta, "delta")):
        assert plot.buttonsHidden, f"{which} chart still shows the auto-range button"
        assert not plot.menuEnabled(), f"{which} chart still has the pyqtgraph context menu"
        assert plot.getViewBox().state["mouseEnabled"] == [True, True], (
            f"{which} chart lost its intentional pan/zoom")
    print("test_plots_view_hides_pyqtgraph_hover_chrome OK")


# -------------------------------------- D2: a failed RELOAD must not corrupt _paths/title/session
def test_failed_reload_preserves_paths_title_and_session():
    """D2: File ▸ Open / Load full recording on a missing/corrupt file while a good session is
    loaded must leave the previous session untouched — the error dialog promises exactly that.
    The bug was _load assigning self._paths BEFORE the guarded Session.load, so a failed reload
    desynced _paths (and every export source / title / sync that reads it) from the still-loaded
    session. Drive the path logic directly (no pacer / no real load): seed a good session + _paths
    + title, run the failure handler (the branch _load takes on a caught load error), and assert
    nothing moved. A separate FIRST-load failure (no session yet) must instead SEED _paths."""
    from PySide6.QtWidgets import QMainWindow

    from studio.app import StudioWindow

    # Construct the QMainWindow base (so setWindowTitle / QMessageBox parent work) but SKIP the
    # heavy StudioWindow.__init__ (which would run a real load). __new__ + QMainWindow.__init__.
    w = StudioWindow.__new__(StudioWindow)
    QMainWindow.__init__(w)
    good = ["/Users/x/Desktop/D24/GOOD.MP4"]
    w._paths = list(good)
    w.session = object()  # a stand-in "good session" the failed reload must not replace
    good_session = w.session
    w.setWindowTitle("pacer studio — GOOD")

    # Avoid the modal dialog blocking the headless test (the dialog itself isn't under test). The
    # handler now builds a QMessageBox and calls .exec(), so stub the instance exec().
    from PySide6.QtWidgets import QMessageBox
    orig_exec = QMessageBox.exec
    QMessageBox.exec = lambda self: QMessageBox.Ok
    try:
        # The failed RELOAD: _load catches the load error and calls _on_load_failed. A session is
        # already set, so it must take the "leave the working UI intact" branch.
        w._on_load_failed(["/nonexistent/bad.MP4"], RuntimeError("Failed to open file"))
    finally:
        QMessageBox.exec = orig_exec

    assert w._paths == good, f"_paths corrupted by a failed reload: {w._paths}"
    assert w.windowTitle() == "pacer studio — GOOD", w.windowTitle()
    assert w.session is good_session, "the failed reload replaced the good session"

    # FIRST-load failure (no session yet): _on_load_failed must SEED _paths so readers that stay
    # reachable (the still-enabled "Load full recording" action) always find a value.
    w2 = StudioWindow.__new__(StudioWindow)
    QMainWindow.__init__(w2)
    QMessageBox.exec = lambda self: QMessageBox.Ok
    try:
        w2._on_load_failed(["/nonexistent/first.MP4"], RuntimeError("boom"))
    finally:
        QMessageBox.exec = orig_exec
    assert w2._paths == ["/nonexistent/first.MP4"], w2._paths
    assert not hasattr(w2, "session")
    print("test_failed_reload_preserves_paths_title_and_session OK")


def test_on_load_failed_async_drops_a_stale_token():
    """The async failed-load slot guards on the load token: a STALE async failure (superseded by a
    newer load) must be dropped — not pop an error dialog, not emit loadFinished, and not reseed the
    welcome/_paths (which on a first-load failure would clobber the current good state). The
    loaded()-drop half is already covered (test_reentrant_load_applies_only_latest); this pins the
    FAILED-path guard (app._on_load_failed_async), which had no test."""
    from PySide6.QtWidgets import QMainWindow

    from studio.app import StudioWindow

    def _bare():
        w = StudioWindow.__new__(StudioWindow)
        QMainWindow.__init__(w)
        return w

    # (1) STALE token (< current) -> the whole handler is a no-op.
    w = _bare()
    w._load_token = 5
    w._paths = ["/keep/CURRENT.MP4"]
    w.session = object()
    kept_paths, kept_session = list(w._paths), w.session
    ran = {"failed": 0, "finished": 0}
    w._on_load_failed = lambda paths, exc: ran.__setitem__("failed", ran["failed"] + 1)
    w.loadFinished.connect(lambda: ran.__setitem__("finished", ran["finished"] + 1))
    w._on_load_failed_async(3, ["/stale/OLD.MP4"], RuntimeError("stale boom"))
    assert ran["failed"] == 0, "stale async failure must not surface an error"
    assert ran["finished"] == 0, "stale async failure must not emit loadFinished"
    assert w._paths == kept_paths and w.session is kept_session, "stale failure clobbered good state"

    # (2) CURRENT token (== current) -> the failure IS surfaced once + loadFinished emitted.
    w2 = _bare()
    w2._load_token = 7
    ran2 = {"failed": 0, "finished": 0}
    w2._on_load_failed = lambda paths, exc: ran2.__setitem__("failed", ran2["failed"] + 1)
    w2.loadFinished.connect(lambda: ran2.__setitem__("finished", ran2["finished"] + 1))
    w2._on_load_failed_async(7, ["/current/NEW.MP4"], RuntimeError("real boom"))
    assert ran2["failed"] == 1, "a current async failure must surface via _on_load_failed once"
    assert ran2["finished"] == 1, "a current async failure must emit loadFinished"
    print("test_on_load_failed_async_drops_a_stale_token OK")


def test_load_failure_message_is_plain_language():
    """The honest-failure-UX fix: _load_failure_message maps the actionable load failures to plain
    sentences and NEVER leaks a raw Python class name (RuntimeError/KeyError/…) into the headline.
    The raw text stays in the dialog details / console log only. (The full per-case classification
    table — folder / missing / empty / unreadable / truncated-GoPro / non-GoPro — is pinned in
    tests/test_load_failure.py.)"""
    from studio.app import StudioWindow
    msg = StudioWindow._load_failure_message

    # A real-but-non-GoPro MP4 (exists on disk, non-empty): GPMFSource raises "Failed to open file",
    # which the ingest layer types as TelemetryUnreadable (what Session.load surfaces).
    import tempfile

    from studio.ingest import TelemetryUnreadable
    with tempfile.NamedTemporaryFile(suffix=".mp4") as tf:
        tf.write(b"\x00" * 64)
        tf.flush()
        m = msg([tf.name], TelemetryUnreadable(f"Failed to open file: {tf.name}"))
    assert "GoPro" in m and "GPS" in m, m
    assert "RuntimeError" not in m, f"leaked the class name: {m}"

    # A missing file: distinguished from non-GoPro by the path check.
    m_missing = msg(["/nonexistent/gone.MP4"], RuntimeError("Failed to open file: /nonexistent/gone.MP4"))
    assert "moved" in m_missing.lower() and "deleted" in m_missing.lower(), m_missing
    assert "RuntimeError" not in m_missing, m_missing

    # An unexpected cause (e.g. a numpy/binding KeyError): a generic honest message, still no class
    # name up front.
    m_other = msg(["/nonexistent/x.MP4"], KeyError("GPS9"))
    assert "KeyError" not in m_other, f"leaked the class name: {m_other}"
    assert m_other and m_other[0].isupper(), m_other  # a real sentence, not a traceback fragment
    print("test_load_failure_message_is_plain_language OK")


# --------------------------------------------------------------------- F3
def _bare_session_with_lap(lap_id=2):
    """A bare Session (tests/_synthetic factory) carrying ONE lap's cached xy + (times,dists),
    patched so the F3 helpers run with no pacer. The lap is a simple curve; a far-away point must
    still resolve to the NEAREST point WITHIN this lap (never escape it) and the time clamps to
    the lap window."""
    n = 50
    t0 = 100.0
    xs = np.linspace(0.0, 100.0, n)
    ys = np.sin(np.linspace(0, math.pi, n)) * 20.0
    ts = t0 + np.arange(n) * 0.1
    dists = np.linspace(0.0, 250.0, n)
    s = bare_session({lap_id: (ts, dists)})
    # _lap_xy_t calls _lap_trace_xyt + _lap_time_dist; stub _lap_trace_xyt to our arrays.
    s._lap_trace_xyt = lambda lid: (xs, ys, ts)  # noqa: ARG005
    return s, lap_id, xs, ys, ts


def test_nearest_index_in_lap_stays_in_lap():
    s, lid, xs, ys, ts = _bare_session_with_lap()
    # A query point well outside the lap's x-range resolves to an ENDPOINT index in [0, n).
    i = s.nearest_index_in_lap(lid, 1000.0, 0.0)
    assert i == len(xs) - 1, i  # nearest is the far (max-x) end of the lap
    j = s.nearest_index_in_lap(lid, -1000.0, 0.0)
    assert j == 0, j
    # A point near the middle resolves to a middle index — never out of range.
    k = s.nearest_index_in_lap(lid, 50.0, 25.0)
    assert 0 <= k < len(xs)
    print("test_nearest_index_in_lap_stays_in_lap OK")


def test_nearest_time_in_lap_clamps_to_window():
    s, lid, xs, ys, ts = _bare_session_with_lap()
    t_lo, t_hi = float(ts[0]), float(ts[-1])
    # Far past the end → clamps to the lap's last time; far before → first time.
    assert abs(s.nearest_time_in_lap(lid, 1e6, 0.0) - t_hi) < 1e-9
    assert abs(s.nearest_time_in_lap(lid, -1e6, 0.0) - t_lo) < 1e-9
    # An interior point lands strictly inside the window.
    t_mid = s.nearest_time_in_lap(lid, 50.0, 25.0)
    assert t_lo <= t_mid <= t_hi
    print("test_nearest_time_in_lap_clamps_to_window OK")


# ----------------------------------------------------- dropout-lap low-confidence flag
def _bare_session_with_times(times_by_lap, valid):
    """A bare Session whose per-lap kept-point times are stubbed (the valid-lap set is seeded
    through the factory's memo), so the read-only dropout helpers run with no pacer /
    telemetry file."""
    s = bare_session(valid=valid)
    s._lap_point_times = lambda lid: times_by_lap[lid]  # noqa: ARG005
    return s


def test_dropout_detection_interior_gap_over_threshold():
    """A lap is a dropout iff its KEPT-point times have an interior delta > 0.35 s (the gap
    threshold). A steady ~10 Hz trace is clean; a >0.35 s hole flags it. The lap's open
    start/finish ends are NOT interior gaps."""
    clean = [round(0.1 * i, 3) for i in range(50)]         # steady 0.1 s steps — no dropout
    # An interior 0.6 s hole after the 20th sample (last clean t=1.9; next jumps to 2.5) →
    # one dropout gap of 0.6 s.
    dropped = clean[:20] + [round(2.5 + 0.1 * i, 3) for i in range(20)]
    # A delta just UNDER the threshold (0.3 s): last clean t=0.9; next is 1.2 (delta 0.3 s) →
    # jitter, not a dropout.
    jitter = clean[:10] + [round(1.2 + 0.1 * i, 3) for i in range(10)]
    assert gapfill.find_gaps(clean) == []
    assert len(gapfill.find_gaps(dropped)) == 1
    assert gapfill.find_gaps(jitter) == []

    s = _bare_session_with_times({0: clean, 1: dropped, 2: jitter, 3: clean},
                                 valid=[0, 1, 2])  # lap 3 is INVALID — excluded from the flag
    assert s.lap_has_dropout(1) is True
    assert s.lap_has_dropout(0) is False and s.lap_has_dropout(2) is False
    # Only the VALID dropout lap (1) is flagged; the invalid lap 3 is never considered.
    assert s.dropout_lap_ids() == {1}
    print("test_dropout_detection_interior_gap_over_threshold OK")


# ------------------------------------------------- lap_at_time boundary (bug: lap-click jump)
class _FakeLaps:
    """Minimal stand-in for the pacer laps object exposing the two methods lap_at_time needs.
    `starts` are the per-lap start timestamps; laps are CONTIGUOUS (each lap ends exactly where
    the next begins) — the arrangement that exposed the inclusive-boundary jump."""

    def __init__(self, starts, end):
        self._starts = starts
        self._end = end  # finish timestamp of the last lap

    def laps_count(self):
        # lap_at_time now builds its window table through Session.lap_window, which bounds-checks
        # the id against laps_count() (the [start, start+lap_time) window definition is single-
        # sourced there). The fake exposes it so the half-open boundary test still drives the
        # real code path; the assertions below are unchanged.
        return len(self._starts)

    def start_timestamp(self, lid):
        return self._starts[lid]

    def lap_time(self, lid):
        nxt = self._starts[lid + 1] if lid + 1 < len(self._starts) else self._end
        return nxt - self._starts[lid]


def _bare_session_for_lap_at_time(starts, end, valid):
    s = bare_session(valid=valid)
    s.laps = _FakeLaps(starts, end)
    return s


def test_lap_at_time_boundary_resolves_to_starting_lap():
    """A `t` exactly on a (contiguous) lap boundary must resolve to the lap that STARTS there,
    not the one that ends there. This is the time `start_timestamp(lap)` produced when a lap is
    selected, so an inclusive upper bound jumped the highlight/charts back one lap. The window is
    half-open `[start, end)` so each lap's exact start belongs to THAT lap."""
    starts = [10.0, 80.0, 150.0, 220.0]  # 4 contiguous laps, each 70 s
    s = _bare_session_for_lap_at_time(starts, end=290.0, valid=[0, 1, 2, 3])
    # Every lap's exact start resolves to itself — no off-by-one jump.
    for lid, st in enumerate(starts):
        assert s.lap_at_time(st) == lid, (lid, st, s.lap_at_time(st))
    # Interior points still resolve normally.
    assert s.lap_at_time(45.0) == 0
    assert s.lap_at_time(115.0) == 1
    # Just below a boundary stays in the previous lap (the half-open lower edge of the next lap).
    assert s.lap_at_time(80.0 - 1e-6) == 0
    # The exact finish of the LAST lap falls outside (a between-laps None that follow HOLDS).
    assert s.lap_at_time(290.0) is None
    # Before the first lap / after the session → None.
    assert s.lap_at_time(0.0) is None and s.lap_at_time(1000.0) is None
    print("test_lap_at_time_boundary_resolves_to_starting_lap OK")


def test_lap_at_time_skips_invalid_lap_gap():
    """When an invalid lap sits between two valid laps, the invalid lap's time span resolves to
    None (not silently to a neighbour) — the half-open fix must not bridge that gap."""
    starts = [10.0, 80.0, 150.0, 220.0]
    # Lap 1 is INVALID (excluded) → its [80,150) span must be None, not lap 0 or lap 2.
    s = _bare_session_for_lap_at_time(starts, end=290.0, valid=[0, 2, 3])
    assert s.lap_at_time(100.0) is None       # inside the invalid lap → None
    assert s.lap_at_time(80.0) is None        # invalid lap's start → None
    assert s.lap_at_time(150.0) == 2          # valid lap 2's start resolves to 2
    assert s.lap_at_time(45.0) == 0
    print("test_lap_at_time_skips_invalid_lap_gap OK")


# ----------------------------------------------------------- auto-follow (lap-change edge)
class _Recorder:
    """A tiny stand-in for the table / plots / video collaborators, recording the calls the
    follow logic makes so we can assert the EDGE semantics without pacer / a telemetry file."""

    def __init__(self):
        self.selected = []      # every table.select(ids)
        self.table_calls = []   # table.set_current_lap / select, in call order
        self.lap_sets = []      # every plots.set_laps(ids)
        self.seeks = []         # any video.seek(...) — must stay EMPTY (no playback fight)
        self.placed = []        # plots.set_playhead_time(t, force=True) while dragging
        self._dragging = False

    # table
    def select(self, ids):
        self.selected.append(list(ids))
        self.table_calls.append("select")

    def set_current_lap(self, lap_id):
        self.table_calls.append(f"current {lap_id}")

    # plots
    def set_laps(self, ids):
        self.lap_sets.append(list(ids))

    def is_dragging(self):
        return self._dragging

    def set_playhead_time(self, t, *, force=False):
        self.placed.append(t)

    # video
    def seek(self, t):
        self.seeks.append(t)


def _follow_window(best_lap):
    """A CentralView built without __init__ (no Qt/pacer), with the collaborators the
    auto-follow logic touches stubbed by a recorder, so `_follow_current_lap` runs unchanged.

    F7: the per-frame auto-follow + selection logic moved off StudioWindow onto CentralView (which
    now OWNS the session-scoped panels + the shared cursor); the method body is byte-identical, so
    these tests construct the view that owns it. F5: the auto-follow cursor lives on a shared
    PlaybackState (`w._playback.followed_lap`) — seed one here for the __new__'d view."""
    from studio.central_view import CentralView  # local import: keeps the F1/F5 tests pacer-free
    from studio.playback_state import PlaybackState

    w = CentralView.__new__(CentralView)
    rec = _Recorder()
    w._playback = PlaybackState()  # followed_lap starts None
    w.table = rec
    w.plots = rec
    w.video = rec

    class _Sess:
        def best_lap_id(self):
            return best_lap

    w.session = _Sess()
    return w, rec


def test_select_lap_seeks_into_lap_despite_ms_quantization():
    """Selecting a lap must seek a hair INTO it so the player's whole-ms seek quantization can't
    land just before the (contiguous) boundary and resolve to the previous lap. Asserts the
    seeded `_followed_lap` and the lap resolved from the QUANTIZED seek position both equal the
    clicked lap — the fix for 'clicking a lap selects a different lap'."""
    from studio.central_view import CentralView
    from studio.playback_state import PlaybackState

    starts = [10.0, 80.000005, 150.000166, 220.000714]  # contiguous; non-ms-aligned boundaries
    sess = _bare_session_for_lap_at_time(starts, end=290.0, valid=[0, 1, 2, 3])
    sess.best_lap_id = lambda: 0

    # F7: _on_laps_selected (with its seek-into-lap nudge) is now owned by CentralView.
    w = CentralView.__new__(CentralView)
    w.session = sess
    w._playback = PlaybackState()  # F5: auto-follow cursor lives on the shared PlaybackState
    rec = _Recorder()
    w.table = rec
    w.plots = rec

    class _Vid:
        def __init__(self):
            self.pos = None

        def seek(self, t):
            # mimic QMediaPlayer.setPosition(int(seconds*1000)) — truncate to whole ms
            self.pos = int(t * 1000) / 1000.0

    vid = _Vid()
    w.video = vid

    for lid in (1, 2, 3):
        w._playback.followed_lap = None
        w._on_laps_selected([lid], seek=True)
        # The seeded follow lap is the clicked lap (not the previous one).
        assert w._playback.followed_lap == lid, (lid, w._playback.followed_lap)
        # And the lap resolved from the ACTUAL (ms-quantized) seek position is also the clicked
        # lap — i.e. when the post-seek tick runs lap_at_time(position) it won't jump back.
        assert sess.lap_at_time(vid.pos) == lid, (lid, vid.pos, sess.lap_at_time(vid.pos))
    print("test_select_lap_seeks_into_lap_despite_ms_quantization OK")


def test_follow_switches_only_on_lap_edge():
    """Crossing into a new lap switches the charts to [current, best]; staying in the same lap
    does NOT re-switch (edge only); the table re-select uses the no-seek programmatic path."""
    w, rec = _follow_window(best_lap=9)
    # Enter lap 0 → switch to [0, 9].
    w._follow_current_lap(0, t=10.0)
    assert w._playback.followed_lap == 0
    assert rec.lap_sets[-1] == [0, 9] and rec.selected[-1] == [0, 9]
    # Same lap again (another tick) → NO new switch (edge only).
    n_before = len(rec.lap_sets)
    w._follow_current_lap(0, t=11.0)
    assert len(rec.lap_sets) == n_before, "re-switched within the same lap (not an edge)"
    # Cross into lap 1 → switch to [1, 9].
    w._follow_current_lap(1, t=80.0)
    assert w._playback.followed_lap == 1 and rec.lap_sets[-1] == [1, 9]
    # Cross 3 more boundaries → exactly 3 more switches (count == boundaries).
    base = len(rec.lap_sets)
    for lid in (2, 3, 4):
        w._follow_current_lap(lid, t=100.0 + lid)
    assert len(rec.lap_sets) - base == 3
    # The ▶ mark lands BEFORE each select, so the table's select knows the ▶ row and scrolls
    # once per lap change, not up to the best lap and back down (cool/the-current-lap-row-...).
    assert rec.table_calls[-2:] == ["current 4", "select"], rec.table_calls
    # No seek was EVER emitted by the follow (it must not fight playback).
    assert rec.seeks == [], rec.seeks
    print("test_follow_switches_only_on_lap_edge OK")


def test_follow_holds_last_lap_on_none_region():
    """A None lap_at_time (lead-in / between laps / cool-down) HOLDS the last followed lap —
    never blanks the charts — and the next valid lap is picked up."""
    w, rec = _follow_window(best_lap=9)
    w._follow_current_lap(5, t=50.0)
    assert w._playback.followed_lap == 5
    n = len(rec.lap_sets)
    # None region: hold — no set_laps, followed unchanged.
    w._follow_current_lap(None, t=400.0)
    assert w._playback.followed_lap == 5 and len(rec.lap_sets) == n, "blanked/changed in a None region"
    # Next valid lap is picked up on the edge out of the None region.
    w._follow_current_lap(7, t=500.0)
    assert w._playback.followed_lap == 7 and rec.lap_sets[-1] == [7, 9]
    print("test_follow_holds_last_lap_on_none_region OK")


def test_follow_current_is_best_shows_single_lap():
    """When the current lap IS the best lap, the charts show just [best] (no duplicate overlay),
    and a drag in progress re-places the cursor in the followed lap (resolves the off-lap caveat)."""
    w, rec = _follow_window(best_lap=9)
    rec._dragging = True
    w._follow_current_lap(9, t=1100.0)
    assert w._playback.followed_lap == 9 and rec.lap_sets[-1] == [9], rec.lap_sets[-1]
    assert rec.placed == [1100.0], "cursor not re-placed mid-drag after the follow switch"
    print("test_follow_current_is_best_shows_single_lap OK")


class _StubVisible:
    """A stand-in panel/strip that only tracks its setVisible() state, so the CentralView show/hide
    toggles (coaching / excluded) can be tested without a real Qt widget build."""
    def __init__(self):
        self._visible = True

    def setVisible(self, on):
        self._visible = bool(on)

    def isVisible(self):
        return self._visible


class _StubExcludedTable:
    """A stand-in LapTable that records set_excluded_visible() calls, so the CentralView
    excluded-visible toggle can be tested without the real table build."""
    def __init__(self):
        self.excluded_visible = None

    def set_excluded_visible(self, on):
        self.excluded_visible = bool(on)


def test_excluded_strip_view_toggle_delegates_to_lap_table():
    """Declutter PR: View ▸ Show excluded laps delegates to LapTable.set_excluded_visible via
    CentralView.set_excluded_visible. Drives the view method directly (the build-time apply + the
    toggle)."""
    from studio.central_view import CentralView

    w = CentralView.__new__(CentralView)
    w._excluded_visible = True
    table = _StubExcludedTable()
    w.table = table
    # Build-time apply pushes the window default onto the table.
    w._apply_excluded_visible()
    assert table.excluded_visible is True

    w.set_excluded_visible(False)
    assert w._excluded_visible is False
    assert table.excluded_visible is False

    w.set_excluded_visible(True)
    assert table.excluded_visible is True
    print("test_excluded_strip_view_toggle_delegates_to_lap_table OK")


# ----------------------------------------------------- F3: the single rebuild-derived-views seam
class _ViewSpy:
    """A stand-in for a derived-view collaborator (table / corner_table / map / stats /
    plots) that records which of its refresh methods were invoked, so we can assert the rebuild
    seam touches the UNION of views — without building any real pyqtgraph/Qt panels."""

    def __init__(self):
        self.calls = []  # ordered method-name log, e.g. ["refresh", "set_corners", ...]

    def __getattr__(self, name):
        # Any method the seam calls on a view is recorded and treated as a harmless no-op. Guard
        # the dunder/private lookups so the recorder itself stays well-behaved.
        if name.startswith("_"):
            raise AttributeError(name)

        def _rec(*_a, **_k):
            self.calls.append(name)
        return _rec


class _ChipSpy:
    """The `vs ideal` chip's surface, Qt-free.

    The rebuild seam gained a step: it re-syncs the hero's reference chip on the SAME fact the
    Stats IDEAL LAP block and the `Ideal lap` toggle gate on (`ideal_donor_lap_id`), because that
    was the one surface #211 left ungated. This spy is what lets the Qt-free seam test keep
    running the real `rebuild_derived_views` body — and lets it assert the sync happened."""

    def __init__(self):
        self.enabled = True
        self.checked = True
        self.tip = ""
        self.blocked = False

    def setToolTip(self, text):
        self.tip = text

    def toolTip(self):
        return self.tip

    def setEnabled(self, on):
        self.enabled = bool(on)

    def isEnabled(self):
        return self.enabled

    def setChecked(self, on):
        self.checked = bool(on)

    def isChecked(self):
        return self.checked

    def blockSignals(self, on):
        was, self.blocked = self.blocked, bool(on)
        return was


def _rebuild_window(comparing=False):
    """A CentralView built WITHOUT __init__ (no Qt/pacer), with every derived-view collaborator
    replaced by a _ViewSpy and the two leaf refresh helpers (_refresh_driving_channels /
    _refresh_sector_lines) + _select_default replaced by call counters, so the SHARED rebuild seam
    (rebuild_derived_views) runs UNCHANGED on top of these spies.

    F7: the rebuild seam + the derived-view panels moved off StudioWindow onto CentralView (which
    now owns them); the seam body is byte-identical. _apply_reference_change still lives on the
    WINDOW (a persistent Coaching-menu action) but now delegates the refresh to self.view's seam — so
    the two reference tests below wrap the returned spied view in a StudioWindow via _ref_window."""
    from studio.central_view import CentralView

    w = CentralView.__new__(CentralView)
    w.table = _ViewSpy()
    w.corner_table = _ViewSpy()
    w.map = _ViewSpy()
    w.opportunities = _ViewSpy()
    # `_stats`, not `stats_view`: since P1 the Stats page is reached through a read-only
    # CentralView property that flushes a deferred render before handing the widget over, and the
    # raw attribute is what the seam itself drives. Assertions below read `w._stats.calls`.
    w._stats = _ViewSpy()
    w.plots = _ViewSpy()

    # _comparing() reads self.compare; mimic its on/off via the real predicate's contract.
    w.compare = SimpleNamespace(active=comparing)

    # session.corners.corner_map_markers is the one session read the seam makes directly
    # (set_corners arg); stub the corners service so no pacer is needed.
    w.session = SimpleNamespace(corners=SimpleNamespace(corner_map_markers=lambda: []))

    # The hero's reference chip + the two pieces of state _sync_ideal_readout owns. This session
    # stub answers neither ideal accessor, so the seam must land on "none" — a chip that offers a
    # reference the session cannot supply is the defect the sync exists to prevent.
    w.ideal_readout_btn = _ChipSpy()
    w._ideal_readout_wanted = True
    w._ideal_state = "stitched"

    # Replace the two leaf helpers + the selection step with counters so we can assert each was
    # invoked exactly through the seam (the real bodies push to plots/map and are tested elsewhere).
    rec = SimpleNamespace(driving=0, sector=0, select=0, update_ref=0)

    def _driving():
        rec.driving += 1

    def _sector(mode=None):  # noqa: ARG001 — matches the real signature
        rec.sector += 1

    def _select():
        rec.select += 1

    w._refresh_driving_channels = _driving
    w._refresh_sector_lines = _sector
    w._select_default = _select
    return w, rec


def _ref_window(comparing=False):
    """A StudioWindow built WITHOUT __init__ whose `.view` is a spied CentralView (from
    _rebuild_window), so the WINDOW's _apply_reference_change — which delegates the derived-view
    refresh to self.view.rebuild_derived_views and ends in self._update_reference_status — runs
    unchanged. _update_reference_status is replaced by a counter (its real body drives the
    persistent menu + chip, tested via the smoke harness)."""
    from studio.app import StudioWindow

    view, rec = _rebuild_window(comparing=comparing)
    w = StudioWindow.__new__(StudioWindow)
    w.view = view
    # has_reference()/reference_*() back the real _update_reference_status; the window keeps `session`.
    w.session = SimpleNamespace(
        has_reference=lambda: False,
        reference_session=lambda: None,
    )

    def _update_ref():
        rec.update_ref += 1

    w._update_reference_status = _update_ref
    return w, rec


def test_rebuild_derived_views_refreshes_the_union_of_views():
    """rebuild_derived_views(reselect=True) must refresh the FULL union of session-derived views:
    table.refresh, map.refresh_overlays, map.set_corners, corner_table.refresh,
    the stats/opportunities refreshes, the driving-channel refresh, the default re-selection and the sector-line
    refresh — the single seam every refresh path now routes through."""
    w, rec = _rebuild_window(comparing=False)

    w.rebuild_derived_views(reselect=True)

    assert "refresh" in w.table.calls, "table not refreshed"
    assert "refresh_overlays" in w.map.calls, "map overlays not refreshed"
    assert "set_corners" in w.map.calls, "map corners not re-pushed"
    assert "refresh" in w.corner_table.calls, "corner table not refreshed"
    assert "refresh" in w.opportunities.calls, "opportunities panel not refreshed"
    # P1: the seam asks the page to render WHEN IT CAN BE SEEN — StatsView itself decides whether
    # that is now or on its next showEvent, so the seam's obligation is this one call.
    assert "refresh_when_shown" in w._stats.calls, "stats page not refreshed"
    assert rec.driving == 1, "driving channels not refreshed"
    assert rec.sector == 1, "sector lines not refreshed"
    # reselect=True picks the default selection and does NOT redraw the (absent) compare overlay.
    assert rec.select == 1, "default selection not made"
    assert "refresh" not in w.plots.calls, "plots.refresh ran despite reselect=True"

    # Ordering invariants that matter: map overlays + corners before the corner consumers, and the
    # sector lines after the selection (they re-derive against the now-current selection/axis).
    mc = w.map.calls
    assert mc.index("refresh_overlays") < mc.index("set_corners"), mc
    print("test_rebuild_derived_views_refreshes_the_union_of_views OK")


def test_rebuild_derived_views_compare_branch_refreshes_plots_not_reselect():
    """reselect=False (compare mode) must refresh the pinned [A,B] overlay via plots.refresh()
    instead of re-selecting the two fastest laps (which would tear the comparison down) — while
    still refreshing every other derived view."""
    w, rec = _rebuild_window(comparing=True)

    w.rebuild_derived_views(reselect=False)

    assert rec.select == 0, "re-selected in compare mode (would collapse the comparison)"
    assert "refresh" in w.plots.calls, "compare overlay (plots.refresh) not refreshed"
    # The rest of the union is still refreshed regardless of the selection branch.
    assert "refresh" in w.table.calls and "set_corners" in w.map.calls
    assert rec.driving == 1 and rec.sector == 1
    print("test_rebuild_derived_views_compare_branch_refreshes_plots_not_reselect OK")


def test_apply_reference_change_now_refreshes_corners_and_driving_channels():
    """THE FIX: _apply_reference_change previously OMITTED map.set_corners() and
    _refresh_driving_channels(), so a reference load/clear left the per-corner map markers and the
    brake/coast glyphs stale even though the reference changes the per-corner Δ baseline. Routing
    it through rebuild_derived_views means both are now invoked — proven here on the spied view."""
    w, rec = _ref_window(comparing=False)

    w._apply_reference_change()

    # The drift fix: these two were NOT called by the old reference path; they must be now.
    assert "set_corners" in w.view.map.calls, "FIX REGRESSED: reference path skips map.set_corners"
    assert rec.driving == 1, "FIX REGRESSED: reference path skips _refresh_driving_channels"
    # And it still does everything the old path did (plus updates the reference status chip last).
    assert "refresh" in w.view.table.calls and "refresh_overlays" in w.view.map.calls
    assert "refresh" in w.view.corner_table.calls
    assert rec.select == 1 and rec.sector == 1
    assert rec.update_ref == 1, "_update_reference_status not called after the rebuild"
    # ...and the hero's reference chip is re-synced by the SAME seam, on the same fact the Stats
    # block and the chart toggle gate on. A reference load re-partitions nothing, but a start-line
    # drag comes through here too, and that CAN turn a stitched ideal into a single-donor one.
    assert w.view._ideal_state == "none", w.view._ideal_state
    assert not w.view.ideal_readout_btn.isEnabled()
    assert not w.view.ideal_readout_btn.isChecked()
    assert "no corners" in w.view.ideal_readout_btn.toolTip()
    print("test_apply_reference_change_now_refreshes_corners_and_driving_channels OK")


def test_apply_reference_change_keeps_pinned_pair_while_comparing():
    """While comparing, a reference change must refresh the pinned [A,B] overlay (plots.refresh),
    NOT re-select — reselect is gated on not self.view._comparing()."""
    w, rec = _ref_window(comparing=True)

    w._apply_reference_change()

    assert rec.select == 0, "reference change re-selected while comparing"
    assert "refresh" in w.view.plots.calls, "compare overlay not refreshed on reference change"
    # The drift fix still holds in the compare branch.
    assert "set_corners" in w.view.map.calls and rec.driving == 1
    assert rec.update_ref == 1
    print("test_apply_reference_change_keeps_pinned_pair_while_comparing OK")


# ----------------------------------------------------- F7: atomic CentralView swap
class _FakeView:
    """A stand-in CentralView for the swap test: records dispose() (the pre-swap teardown) and
    carries a `video` so _video_do has something to resolve to. No Qt/pacer — a plain object the
    fake setCentralWidget below just stores."""
    n_built = 0

    def __init__(self, *_a, **_k):
        type(self).n_built += 1
        self.disposed = False
        self.video = SimpleNamespace(name=f"video#{type(self).n_built}")
        # The real CentralView exposes `timingEdited` + `lapTabChanged` + `gridSizesChanged` +
        # `videoFocusChanged` signals that _build_ui connects (Edit ▸ Undo enablement / persisting the
        # coaching collapse / driving the window fullscreen for video focus); the swap test only needs
        # a .connect() no-op for each.
        self.timingEdited = SimpleNamespace(connect=lambda *_a, **_k: None)
        self.lapTabChanged = SimpleNamespace(connect=lambda *_a, **_k: None)
        self.gridSizesChanged = SimpleNamespace(connect=lambda *_a, **_k: None)
        self.videoFocusChanged = SimpleNamespace(connect=lambda *_a, **_k: None)
        self.statusNotice = SimpleNamespace(connect=lambda *_a, **_k: None)  # U2 notice channel
        # …and the Marks page's own five intents, which _build_ui also connects. `set_marks` is
        # deliberately NOT here: _refresh_marks gates on `hasattr(view, "set_marks")`, so leaving
        # it off keeps this fake out of the marks surface while still proving the wiring is made.
        #
        # A MISSING STUB HERE HANGS THE FILE rather than failing it, which is worth knowing: the
        # AttributeError escapes _build_ui, the ~30 Hz tick timer this test starts then calls
        # `tick()` on a fake that has none, and the excepthook's report dialog spins on it forever
        # (measured: no further output for 10 minutes, the file's own 180 s faulthandler dump the
        # only clue).
        self.marks_panel = SimpleNamespace(
            markActivated=SimpleNamespace(connect=lambda *_a, **_k: None),
            addRequested=SimpleNamespace(connect=lambda *_a, **_k: None),
            editRequested=SimpleNamespace(connect=lambda *_a, **_k: None),
            deleteRequested=SimpleNamespace(connect=lambda *_a, **_k: None),
            extendRequested=SimpleNamespace(connect=lambda *_a, **_k: None))

    def dispose(self):
        self.disposed = True


def test_build_ui_atomic_swap_disposes_old_reuses_timer_and_rechromes():
    """F7: _build_ui must, on a reload, (1) DISPOSE the outgoing view before building the new one,
    (2) install a FRESH CentralView as self.view via setCentralWidget, (3) create the ~30 Hz tick
    timer ONCE and REUSE it across the swap (never a second timer), and (4) leave the window chrome
    (_video_do) resolving to the NEW view's video. Driven on a StudioWindow.__new__'d window with
    CentralView + the chrome-seed helpers stubbed, so no pacer / real panels / event loop are
    needed — only the swap MECHANICS are under test."""
    from PySide6.QtWidgets import QMainWindow

    import studio.app as appmod
    from studio.app import StudioWindow

    # QMainWindow.__init__ is needed so QTimer(self) (parented to the window) constructs; we still
    # SKIP StudioWindow.__init__ (no real load / menus / shortcuts).
    w = StudioWindow.__new__(StudioWindow)
    QMainWindow.__init__(w)
    w._tick_timer = None
    w.session = object()
    w._paths = ["/x/REC.MP4"]
    w._sidecar_path = None
    # Tabbed-panel PR: the window seeds the excluded-strip choice + the persisted lap tab and
    # grid sizes into each fresh view (persisted prefs on the real window); _FakeView swallows
    # the kwargs.
    w._excluded_visible = True
    w._lap_panel_tab = 0
    w._grid_sizes = None
    # Stub the chrome-seed methods _build_ui calls after the swap (they touch the real menu / status
    # bar, irrelevant to the swap mechanics).
    w._sync_full_recording_action = lambda: None
    w._update_reference_status = lambda: None
    # The library controller the real __init__ builds: _build_ui wires the post-drag library
    # refresh, the record chip and the focus list to it (§7.1). _FakeView has no chip or focus
    # panel, so both of those are its own guarded no-ops, exactly as they were on the window.
    from studio.app import STATUS_MS
    from studio.library_controller import LibraryController
    w.library_ctl = LibraryController(w, STATUS_MS)
    # Record setCentralWidget so we can assert the NEW view is what gets installed each build.
    installed = []
    w.setCentralWidget = lambda widget: installed.append(widget)

    # Swap the real CentralView for the fake, and count QTimer constructions so we can prove the
    # timer is built exactly once across both builds.
    orig_view_cls, orig_timer_cls = appmod.CentralView, appmod.QTimer
    timers_made = []

    class _CountingTimer(orig_timer_cls):
        def __init__(self, *a, **k):
            super().__init__(*a, **k)
            timers_made.append(self)

    appmod.CentralView = _FakeView
    appmod.QTimer = _CountingTimer
    _FakeView.n_built = 0
    try:
        # FIRST build: no old view to dispose; a new view installed; the timer created once + started.
        w._build_ui()
        v1 = w.view
        assert isinstance(v1, _FakeView) and installed[-1] is v1, "first view not installed"
        assert _FakeView.n_built == 1
        assert len(timers_made) == 1 and w._tick_timer is timers_made[0], "timer not created once"
        assert w._tick_timer.isActive(), "tick timer not started"
        t1 = w._tick_timer
        # _video_do resolves to v1's video.
        seen = {}
        w._video_do(lambda vid: seen.__setitem__("v", vid))
        assert seen["v"] is v1.video, "_video_do did not resolve to the first view's video"

        # RELOAD: the old view is disposed BEFORE the new is built, a fresh view is installed, and
        # the SAME timer is reused (no second QTimer).
        w._build_ui()
        v2 = w.view
        assert v2 is not v1, "reload reused the same view object"
        assert v1.disposed, "old view NOT disposed before the swap"
        assert not v2.disposed, "new view was disposed"
        assert installed[-1] is v2 and _FakeView.n_built == 2, "new view not installed"
        assert len(timers_made) == 1 and w._tick_timer is t1, "tick timer was REPLACED on reload"
        # _video_do now resolves to v2's video (the new view) — the chrome re-homed atomically.
        seen.clear()
        w._video_do(lambda vid: seen.__setitem__("v", vid))
        assert seen["v"] is v2.video, "_video_do still resolves to the disposed view's video"
    finally:
        appmod.CentralView, appmod.QTimer = orig_view_cls, orig_timer_cls
        # STOP THE REAL ~30 Hz TIMER THIS TEST STARTED. It ticks `_FakeView`, which has no tick(),
        # and the AttributeError reaches the crash reporter's modal — hanging whichever later test
        # next spins the event loop (measured:
        # test_loading_placeholder_shows_indeterminate_busy_bar, 300 s timeout). It used to stop by accident: this window was freed by refcount on return,
        # taking its child timer with it. The library controller attached above holds `win` back
        # (w -> library_ctl -> w, the same cycle `exports` makes on every real window), so it now
        # lives until a cyclic GC pass, and the timer is stopped explicitly instead.
        if w._tick_timer is not None:
            w._tick_timer.stop()
    print("test_build_ui_atomic_swap_disposes_old_reuses_timer_and_rechromes OK")


# F7: _tick on the window is a thin delegate to the live view's tick() — assert the delegation +
# the defensive no-view guard, without a real view.
def test_tick_delegates_to_live_view_and_guards_no_view():
    """The persistent window timer's slot (_tick) must delegate to self.view.tick() and be a safe
    no-op before the first successful load (no view yet)."""
    from studio.app import StudioWindow

    w = StudioWindow.__new__(StudioWindow)
    # No view yet (failed/absent first load): _tick must not raise.
    w._tick()  # no exception == pass
    # With a view, it delegates exactly once per call.
    calls = {"n": 0}
    w.view = SimpleNamespace(tick=lambda: calls.__setitem__("n", calls["n"] + 1))
    w._tick()
    w._tick()
    assert calls["n"] == 2, calls
    print("test_tick_delegates_to_live_view_and_guards_no_view OK")


# ---------------------------------------------------- B3: welcome empty state + drag-and-drop
class _FakeDropEvent:
    """The drag/drop event surface StudioWindow's handlers touch: mimeData() + acceptProposedAction()."""

    def __init__(self, mime):
        self._mime = mime
        self.accepted = False

    def mimeData(self):
        return self._mime

    def acceptProposedAction(self):
        self.accepted = True


def test_welcome_state_when_no_recording():
    """Launched with no path, StudioWindow shows the welcome empty state (not a blank/auto-demo
    window); its "Open demo" button loads a RESOLVED demo recording through the guarded _load
    path. It must NOT fall back to the lapless bundled sample when the demo can't be resolved —
    that produced a blank-looking studio (the honest-first-run-UX fix).

    The button is on every welcome screen (LEFT-24); a demo clip that resolves locally
    (studio.demo.demo_available) makes it say "Open demo", so the env seam points at a real file
    for the length of this test — the label question and the resolve-what-to-load question are
    deliberately separate seams.

    The resolve runs on a DemoResolveWorker (QA L10-03), so each click is awaited rather than
    asserted on the next line."""
    import tempfile
    import time

    from PySide6.QtWidgets import QApplication, QLabel

    from studio import app as app_mod
    from studio.app import DEMO_UNAVAILABLE_MESSAGE, StudioWindow
    from studio.overlays import WelcomeView
    app = QApplication.instance()

    def _await_demo(win, until, deadline_s=20.0):
        end = time.time() + deadline_s
        while time.time() < end and not until():
            app.processEvents()
            time.sleep(0.004)
        return until()

    tmp = tempfile.mkdtemp(prefix="pacer-welcome-demo-")
    clip = os.path.join(tmp, "pacer-demo-lap.mp4")
    with open(clip, "wb") as f:
        f.write(b"\x00" * 16)
    prior = os.environ.get("PACER_DEMO_MP4")
    os.environ["PACER_DEMO_MP4"] = clip
    w = StudioWindow([])
    try:
        cw = w.centralWidget()
        assert isinstance(cw, WelcomeView), type(cw)
        assert cw.open_btn is not None and cw.demo_btn is not None
        loaded = []
        w._load = lambda paths: loaded.append(list(paths))

        # Demo RESOLVES: "Open demo" loads exactly that path through the guarded _load.
        app_mod.demo.resolve_demo_recording = lambda **_k: "/demo/pacer-demo-lap.mp4"
        cw.demo_btn.click()
        assert _await_demo(w, lambda: bool(loaded)), "the demo resolve never settled"
        assert loaded == [["/demo/pacer-demo-lap.mp4"]], loaded

        # Demo UNAVAILABLE (the clip went away under it): no load, and the welcome state is
        # re-shown with an honest message — NOT a silent fall back to the lapless bundled sample.
        loaded.clear()
        app_mod.demo.resolve_demo_recording = lambda **_k: None
        w._open_demo()
        assert _await_demo(w, lambda: w.centralWidget() is not cw), "the demo resolve never settled"
        assert loaded == [], "must not load anything when the demo can't be resolved"
        cw2 = w.centralWidget()
        assert isinstance(cw2, WelcomeView), type(cw2)
        err = [lab for lab in cw2.findChildren(QLabel)
               if lab.property("role") == "WelcomeError"]
        assert err and DEMO_UNAVAILABLE_MESSAGE in err[0].text(), "honest demo-unavailable message"
    finally:
        if prior is None:
            os.environ.pop("PACER_DEMO_MP4", None)
        else:
            os.environ["PACER_DEMO_MP4"] = prior
        w.close()
        w.deleteLater()
    print("test_welcome_state_when_no_recording OK")


def test_loading_placeholder_shows_indeterminate_busy_bar():
    """While Session.load parses a recording, _show_loading_placeholder installs a centred card with
    a role'd "Loading telemetry…" title over an INDETERMINATE QProgressBar (range 0,0) — so a
    multi-second GoPro ingest reads as "working", not frozen. Asserts the bar exists and is
    indeterminate (min == max == 0), and the title carries role "LoadingTitle" for the QSS."""
    from PySide6.QtWidgets import QLabel, QProgressBar

    from studio.app import StudioWindow
    w = StudioWindow([])  # welcome state; no in-flight load
    try:
        w._show_loading_placeholder(["/nonexistent/GX010060.MP4"])
        cw = w.centralWidget()
        bar = cw.findChild(QProgressBar)
        assert bar is not None, "loading placeholder must carry a busy bar"
        assert bar.minimum() == 0 and bar.maximum() == 0, "bar must be INDETERMINATE (range 0,0)"
        titles = [lab for lab in cw.findChildren(QLabel)
                  if lab.property("role") == "LoadingTitle"]
        assert titles, "loading title must carry role 'LoadingTitle' for the theme"
    finally:
        w.deleteLater()
    print("test_loading_placeholder_shows_indeterminate_busy_bar OK")


def test_welcome_view_shows_a_drop_zone():
    """The first-run WelcomeView frames its centred content in a VISIBLE dashed-border drop zone
    (objectName "WelcomeDropZone"), so the drag-and-drop affordance reads on screen instead of only
    being described in the subtitle. The title/subtitle + Open/Open-demo buttons live inside it."""
    from PySide6.QtWidgets import QFrame, QPushButton

    from studio.overlays import WelcomeView
    v = WelcomeView(on_open=lambda: None, on_demo=lambda: None)
    try:
        assert isinstance(v.drop_zone, QFrame), type(v.drop_zone)
        assert v.drop_zone.objectName() == "WelcomeDropZone", v.drop_zone.objectName()
        # the drop zone is the affordance FRAME: the buttons render inside it, not as bare siblings.
        assert v.open_btn in v.drop_zone.findChildren(QPushButton)
        assert v.demo_btn in v.drop_zone.findChildren(QPushButton)
    finally:
        v.deleteLater()
    print("test_welcome_view_shows_a_drop_zone OK")


def test_drag_and_drop_loads_mp4s():
    """Dropping GoPro MP4s on the window loads them (chapter siblings still chain in order, now
    ordered downstream by chapters.group_into_recordings rather than by sorting the drag — see
    _dropped_mp4s / QA L10-02); a drag with no MP4 is not accepted."""
    from PySide6.QtCore import QMimeData, QUrl

    from studio.app import StudioWindow
    mime = QMimeData()
    mime.setUrls([QUrl.fromLocalFile("/x/GX020060.MP4"),
                  QUrl.fromLocalFile("/x/GX010060.MP4"),
                  QUrl.fromLocalFile("/x/notes.txt")])
    # The pure extractor: only .mp4, in DROP order; no URLs -> [].
    assert StudioWindow._dropped_mp4s(mime) == ["/x/GX020060.MP4", "/x/GX010060.MP4"]
    assert StudioWindow._dropped_mp4s(QMimeData()) == []

    w = StudioWindow([])
    try:
        loaded = []
        w._load = lambda paths, drop_notice=None: loaded.append(list(paths))
        enter = _FakeDropEvent(mime)
        w.dragEnterEvent(enter)
        assert enter.accepted, "an MP4 drag should be accepted"
        drop = _FakeDropEvent(mime)
        w.dropEvent(drop)
        assert drop.accepted and loaded == [["/x/GX010060.MP4", "/x/GX020060.MP4"]], loaded
        # A drag without any MP4 is ignored (not accepted, no load).
        txt = QMimeData()
        txt.setUrls([QUrl.fromLocalFile("/x/a.txt")])
        ignored = _FakeDropEvent(txt)
        w.dragEnterEvent(ignored)
        assert not ignored.accepted
    finally:
        w.deleteLater()
    print("test_drag_and_drop_loads_mp4s OK")


# ------------------------------------------------ C1: async (off-UI-thread) Session.load
def _pump_until(pred, secs=30.0):
    """Bounded event-loop pump (no raw sleeps held): processEvents until `pred()` or the deadline.
    Returns whether the predicate became true — the pattern the real-widget tests use to wait for an
    async (worker-QThread) completion."""
    import time
    end = time.time() + secs
    while not pred() and time.time() < end:
        _APP.processEvents()
        time.sleep(0.01)
    return pred()


def test_async_load_settles_off_ui_thread():
    """C1: Session.load runs on a worker QThread, so the window is responsive during it and the
    session/view aren't ready synchronously after __init__. Construct on the bundled sample, pump the
    loop until the load settles, then assert the session + central view are wired up."""
    os.environ.setdefault("PACER_NO_MEDIA", "1")
    from PySide6.QtWidgets import QMessageBox

    from studio.app import StudioWindow
    # A load failure must surface as a fast assertion, never the modal QMessageBox.critical that
    # spins a nested event loop and blocks the headless suite forever (the original C1 CI hang).
    orig_critical = QMessageBox.critical
    QMessageBox.critical = staticmethod(lambda *a, **k: QMessageBox.Ok)
    w = StudioWindow([_BUNDLED_SAMPLE])
    try:
        assert _pump_until(lambda: w.view is not None), "async load never completed"
        assert getattr(w, "session", None) is not None
        assert w.session.point_count() > 0, w.session.point_count()
        assert w.view is not None
        assert list(w._paths) == [_BUNDLED_SAMPLE], w._paths
    finally:
        w._drain_load_workers()  # finish any in-flight worker WITHOUT a GIL-deadlocking wait()
        w.close()
        w.deleteLater()
        QMessageBox.critical = orig_critical
    print("test_async_load_settles_off_ui_thread OK")


def _supersede_one_load(overlap):
    """Open the bundled sample twice in a row, the second open landing at a FORCED point of the first
    worker's life, and return what each load delivered (see test_reentrant_load_applies_only_latest).

    `overlap` names that point. "in_read": the first worker is held at the top of its run() until
    the second open has asked it to stop, so its read starts already cancelled and it MUST report
    through `failed` (LoadCancelled). "returned": the first worker's run() has returned, its `loaded`
    queued but not yet delivered, when the second open lands, so it reports through `loaded` with a
    token that is stale by then. Threading events order the two threads; nothing waits on a clock."""
    import threading

    from studio import workers
    from studio.app import StudioWindow
    from studio.ingest import LoadCancelled
    real_run = workers.SessionLoadWorker.run
    release, returned = threading.Event(), threading.Event()
    w = StudioWindow([])  # welcome state, no in-flight load
    held = w._load_token + 1  # the token the first _load below will carry

    def _run(worker):
        if worker._token != held:
            return real_run(worker)
        if overlap == "in_read":
            release.wait()  # until the superseding open has called cancel() on this worker
        real_run(worker)
        returned.set()
    workers.SessionLoadWorker.run = _run
    try:
        delivered, applied, surfaced = [], [], []
        orig_loaded, orig_failed = w._on_session_loaded, w._on_load_failed_async
        # A delivery the window APPLIES ends in `loadFinished`, emitted inside the slot; a stale one
        # returns before it. Observed, not replayed: a spy that re-ran the token check itself would
        # stay green with the window's own check deleted.
        delivering = [None]
        w.loadFinished.connect(lambda: applied.append(delivering[0]))

        def _loaded(token, paths, session):
            delivered.append((token, "loaded"))
            delivering[0] = token
            orig_loaded(token, paths, session)

        def _failed(token, paths, exc):
            delivered.append((token, "failed", type(exc)))
            delivering[0] = token
            orig_failed(token, paths, exc)
        # Instance attributes before _load: _start_load_worker connects whatever these name.
        w._on_session_loaded, w._on_load_failed_async = _loaded, _failed
        # A failure the window would SURFACE is recorded, not shown: `_on_load_failed` raises its
        # box with exec(), a modal that would hold the headless suite (the QMessageBox.critical
        # stub this test once carried no longer covers it).
        w._on_load_failed = lambda paths, exc: surfaced.append(exc)

        w._load([_BUNDLED_SAMPLE])
        first_token = w._load_token
        assert first_token == held, (first_token, held)
        if overlap == "returned":
            # A plain blocking wait, NOT an event pump: pumping would deliver the first result while
            # it is still current. The worker emits into the GUI thread's queue without needing it.
            assert returned.wait(30), "the first load's read never returned"
        w._load([_BUNDLED_SAMPLE])  # supersede it
        latest_token = w._load_token
        assert latest_token == first_token + 1, (first_token, latest_token)
        release.set()

        # EVERY started load reports exactly once, through `loaded` or `failed`: the second open's
        # card, single load slot and spinner all depend on it. Wait on the deliveries themselves —
        # a view appears the moment the LATEST result applies, before the stale one need report.
        assert _pump_until(lambda: {first_token, latest_token} <= {d[0] for d in delivered}), \
            f"both loads never settled: delivered={delivered}"
        return w, first_token, latest_token, delivered, applied, surfaced, LoadCancelled
    except BaseException:
        release.set()
        w._drain_load_workers()
        w.close()
        w.deleteLater()
        raise
    finally:
        workers.SessionLoadWorker.run = real_run


def test_reentrant_load_applies_only_latest():
    """C1 reentrancy/supersede: two quick _load calls in a row must apply ONLY the latest result,
    with no crash, no error box and a single coherent session — whichever way the first one ends.

    A superseded load ends one of two ways, and the product allows both: its read is stopped
    (S5a: `_load` cancels the running worker, which then reports `failed` with LoadCancelled), or it
    had already finished its read when the cancel landed and reports a stale `loaded`. Which one
    happens on its own is a race over a few milliseconds — on the 0.1 MB bundled sample the whole
    read takes ~7 ms — and this test used to leave it to the clock, recording only `loaded`: on a
    loaded CI VM the cancel landed inside the read and the test reported the correct outcome as
    "both loads never settled: delivered=[2]". Each ending is now forced in turn (see
    `_supersede_one_load`), and both token guards are under test, not whichever the clock picked."""
    os.environ.setdefault("PACER_NO_MEDIA", "1")
    for overlap, first_ends in (("in_read", "failed"), ("returned", "loaded")):
        w, first, latest, delivered, applied, surfaced, LoadCancelled = _supersede_one_load(overlap)
        try:
            kinds = {d[0]: d[1:] for d in delivered}
            assert len(delivered) == 2, (overlap, delivered)  # each load reported once, no more
            # The first load ended the forced way: stopped mid-read, or finished before the cancel.
            want_first = ("failed", LoadCancelled) if first_ends == "failed" else ("loaded",)
            assert kinds[first] == want_first, (overlap, delivered)
            assert kinds[latest] == ("loaded",), (overlap, delivered)
            # Only the LATEST was applied; the stale result — a session or a cancellation — was
            # dropped by its slot's token guard, so no error box either.
            assert applied == [latest], (overlap, applied)
            assert surfaced == [], (overlap, surfaced)
            assert getattr(w, "session", None) is not None, overlap
            assert w.view is not None, overlap
            assert w._loading_token is None and w._pending_load is None, overlap
        finally:
            w._drain_load_workers()  # drain BOTH workers (incl. the superseded one) before teardown
            w.close()
            w.deleteLater()
    print("test_reentrant_load_applies_only_latest OK")


def test_report_problem_opens_github_issues_url():
    """Help ▸ Report a problem… opens the GitHub new-issue page — the only support channel; there
    is no crash reporting / telemetry, so nothing leaves the machine unless the user picks this."""
    from PySide6.QtGui import QDesktopServices

    from studio import app as studio_app
    opened = []
    orig = QDesktopServices.openUrl
    QDesktopServices.openUrl = staticmethod(lambda url: (opened.append(url.toString()), True)[1])
    try:
        studio_app.StudioWindow._report_problem(object())  # body ignores self
    finally:
        QDesktopServices.openUrl = orig
    assert opened == [studio_app.ISSUES_URL], opened
    assert opened[0].startswith("https://github.com/eenndan/pacer/issues"), opened[0]
    print("test_report_problem_opens_github_issues_url OK")


# ----------------------------------------------- off-thread reference load (reliability guard)
def test_reference_load_runs_on_worker_not_main_thread():
    """The cross-recording reference load must NOT run Session.load synchronously on the UI thread
    (it froze the window on the moat "race a friend's GoPro" path). _start_reference_load spawns a
    SessionLoadWorker and adopts the result via set_reference_session on the worker's finished
    signal — so no synchronous load runs in the menu handler. We assert a worker was created and
    that the apply is wired to the worker (not called inline), without a real telemetry file."""
    from studio.app import StudioWindow
    from studio.workers import SessionLoadWorker

    w = StudioWindow([])  # welcome state; no session yet
    try:
        # No primary session -> the guarded picker path is a no-op (nothing to attach a reference to),
        # but the off-thread starter is independent of the picker and is what we exercise.
        w.session = SimpleNamespace()  # a stand-in primary session so _on_reference_loaded proceeds
        sync_calls = []
        # Fail loudly if anything drives the SYNCHRONOUS Session.load_reference on the main thread.
        w.session.load_reference = lambda paths: sync_calls.append(paths)

        applied = []
        w.session.set_reference_session = lambda ref, source_label="": (applied.append(ref), None)[1]
        # _apply_reference_change touches the (absent) view; stub it so the apply path is observable.
        w._apply_reference_change = lambda: applied.append("applied")

        before = set(w._load_workers)
        w._start_reference_load([_BUNDLED_SAMPLE])
        # A worker was created and held (so it isn't GC'd mid-load), and it is a SessionLoadWorker —
        # the SAME machinery as the primary open, not a second bespoke worker class.
        new_workers = set(w._load_workers) - before
        assert len(new_workers) == 1, new_workers
        worker = next(iter(new_workers))
        assert isinstance(worker, SessionLoadWorker), type(worker)
        assert w._ref_load_worker is worker
        # The synchronous load path was NOT taken on the main thread.
        assert sync_calls == [], sync_calls
        # Let the worker settle: on success the apply runs via set_reference_session (queued signal).
        assert _pump_until(lambda: bool(applied), 60.0), "reference load never settled"
        assert applied[-1] == "applied", applied
        assert len(applied) >= 2 and applied[0] is not None, applied  # a ref Session was adopted
    finally:
        w._drain_load_workers()
        w.close()
        w.deleteLater()
    print("test_reference_load_runs_on_worker_not_main_thread OK")


def test_reference_load_supersedes_older_reference():
    """A second reference load must supersede an older in-flight one (bump the token), so a stale
    reference result is dropped rather than clobbering the newer one — mirroring the primary load's
    token guard.

    The supersede is now QUEUED rather than started concurrently (the single-flight the method's
    docstring always promised; see tests/test_load_lifecycle.py for the concurrency assertion). So
    the current worker stays the FIRST one while it runs, and the second request is held — which is
    what this asserts instead of "a second worker was started". The token half is unchanged."""
    from studio.app import StudioWindow

    w = StudioWindow([])
    try:
        w.session = SimpleNamespace()
        w.session.set_reference_session = lambda ref, source_label="": None
        w._apply_reference_change = lambda: None

        w._start_reference_load([_BUNDLED_SAMPLE])
        first_token = w._ref_load_token
        first_worker = w._ref_load_worker
        w._start_reference_load([_BUNDLED_SAMPLE])  # supersede before the first finishes
        assert w._ref_load_token == first_token + 1, (first_token, w._ref_load_token)
        if first_worker is not None and first_worker.isRunning():
            # Single-flight: no SECOND full Session.load runs alongside the first; the newer request
            # waits for it. (The first can also have finished already on a fast sample, in which
            # case the second starts straight away — still never two at once.)
            assert w._ref_load_worker is first_worker, "a concurrent second reference load started"
            assert w._pending_reference_load is not None, "the supersede was not queued"
            assert w._pending_reference_load[0] == w._ref_load_token, w._pending_reference_load
        # A result stamped with the stale first token is ignored by the guard.
        applied = []
        w.session.set_reference_session = lambda ref, source_label="": (applied.append(ref), None)[1]
        w._on_reference_loaded(first_token, [_BUNDLED_SAMPLE], SimpleNamespace())
        assert applied == [], applied  # stale token dropped, no apply
    finally:
        w._drain_load_workers()
        w.close()
        w.deleteLater()
    print("test_reference_load_supersedes_older_reference OK")


# ----------------------------------------------- global exception -> Report-a-problem dialog
def test_show_error_report_details_traceback_and_report_button_opens_issues():
    """_show_error_report builds a themed dialog whose Details carries the full traceback, and whose
    Report-a-problem button opens ISSUES_URL. We monkeypatch QMessageBox.exec to auto-click the
    report button and QDesktopServices.openUrl to capture the URL (no real browser / modal loop)."""
    from PySide6.QtGui import QDesktopServices
    from PySide6.QtWidgets import QMessageBox

    from studio import app as studio_app

    try:
        raise ValueError("boom-token-42")
    except ValueError:
        exc_type, exc, tb = sys.exc_info()

    opened = []
    orig_open = QDesktopServices.openUrl
    orig_exec = QMessageBox.exec
    QDesktopServices.openUrl = staticmethod(lambda url: (opened.append(url.toString()), True)[1])

    # exec() is where the report button would be clicked; simulate that click, then return. NOTE:
    # setDetailedText adds its own "Show Details…" ActionRole button, so match on the button TEXT,
    # not just the role (the report button's text starts with "Report a problem").
    def _fake_exec(self):
        for b in self.buttons():
            if b.text().startswith("Report a problem"):
                # A button click emits clicked -> QMessageBox records it as clickedButton().
                b.click()
                break
        return QMessageBox.Close
    QMessageBox.exec = _fake_exec
    try:
        box = studio_app._show_error_report(exc_type, exc, tb)
    finally:
        QDesktopServices.openUrl = orig_open
        QMessageBox.exec = orig_exec

    # The full traceback (incl. the raised message) is behind Details, not in the headline.
    assert "boom-token-42" in box.detailedText(), box.detailedText()
    assert "ValueError" in box.detailedText(), box.detailedText()
    assert "boom-token-42" not in box.text().split("ValueError")[0], box.text()
    # Clicking the report button opened the SAME issues URL as Help ▸ Report a problem…
    assert opened == [studio_app.ISSUES_URL], opened
    print("test_show_error_report_details_traceback_and_report_button_opens_issues OK")


def test_install_excepthook_sets_handler_and_is_defensive_without_qapplication():
    """main() installs a sys.excepthook (via install_excepthook). The handler is defensive: with no
    QApplication it falls back to the default hook (a plain stderr trace) and never raises — a
    headless/CLI failure still prints normally. We can't easily drop the singleton QApplication in
    this offscreen process, so we assert the hook is installed and that its body never propagates."""
    from studio import app as studio_app

    orig = sys.excepthook
    try:
        studio_app.install_excepthook()
        assert sys.excepthook is studio_app._excepthook
        # Feed the handler a synthetic exception with the report dialog stubbed out (so no modal
        # loop): it must return without raising, whether or not a QApplication is live.
        orig_show = studio_app._show_error_report
        studio_app._show_error_report = lambda *a: None
        try:
            raise RuntimeError("handled-not-raised")
        except RuntimeError:
            et, e, tb = sys.exc_info()
        try:
            studio_app._excepthook(et, e, tb)  # must not propagate
        finally:
            studio_app._show_error_report = orig_show
    finally:
        sys.excepthook = orig
    print("test_install_excepthook_sets_handler_and_is_defensive_without_qapplication OK")


def test_a_library_write_failure_reaches_the_status_bar():
    """§7.5: `update_library` is best-effort by design — the index is additive and a write must
    never break a load — but "best-effort" was implemented as a `print`, which is not a surface.

    Measured on a real recording with the app-support dir chmod'd read-only: `PermissionError(13)`,
    `library.json` absent, 0 entries, and the status bar said only "1 of 3 chapters". The Library
    and the entire PB history are built from that index, so every session silently never happened
    and the next PB toast compares against an index missing everything.

    Also pins the ORDERING that made the first attempt at this fix useless: the clause was in
    `_session_notice()` and STILL not on screen, because the notice was applied before the library
    write it describes."""
    from studio import app as studio_app
    from studio.app import LIBRARY_UNWRITABLE_NOTICE, StudioWindow

    w = StudioWindow([_BUNDLED_SAMPLE])          # a notice needs a loaded session to describe
    try:
        assert _pump_until(lambda: w.view is not None), "async load never completed"
        # the flag the write paths set, and the clause it must produce
        w._library_unwritable = True
        notice = w._session_notice()
        assert notice and LIBRARY_UNWRITABLE_NOTICE in notice, notice
        w._library_unwritable = False
        assert LIBRARY_UNWRITABLE_NOTICE not in (w._session_notice() or ""), w._session_notice()

        # ...and the write path actually sets it. `update_library` swallows by design; what it
        # must not do is swallow SILENTLY.
        class _Sess:
            def library_entry(self, paths):
                return {"track": "T", "best": 60.0, "fingerprint": "f"}
            timing_verified = True
            timing_quality = SimpleNamespace(degraded=False)
            def valid_lap_ids(self):
                return [0, 1]

        real_session = w.session
        w.session = _Sess()                      # the bundled sample is library-EXCLUDED by design
        orig = studio_app.library.upsert_and_save
        studio_app.library.upsert_and_save = _raise_permission
        try:
            w.library_ctl.update_library(["/nowhere/GX010001.MP4"])
        finally:
            studio_app.library.upsert_and_save = orig
            w.session = real_session
        assert w._library_unwritable == (13, None, False), \
            "a failed library write must be remembered"
        # ...with the cause the errno gives (wave 48: EACCES is the one that is about permissions).
        assert ("this session couldn't be added to your library — permission denied on "
                "~/Library/Application Support/pacer; the Library and PB history won't "
                "include it") in (w._session_notice() or ""), w._session_notice()
    finally:
        w.close()
    print("test_a_library_write_failure_reaches_the_status_bar OK")


def _raise_permission(*_a, **_k):
    raise PermissionError(13, "Permission denied")


def test_a_failed_timing_line_save_does_not_look_saved():
    """§7.5: the sidecar write is best-effort too, and the drag stands on screen either way — so a
    failed write was INDISTINGUISHABLE from a good one until the user reopened the recording and
    found their start line gone. The view records the failure; the window's session notice (already
    re-decided on every `timingEdited`) says so for as long as it is true."""
    from studio.app import SIDECAR_UNWRITABLE_NOTICE, StudioWindow

    w = StudioWindow([_BUNDLED_SAMPLE])
    try:
        assert _pump_until(lambda: w.view is not None), "async load never completed"
        assert w.view.sidecar_write_failed is False, "a fresh view has not failed anything"
        assert SIDECAR_UNWRITABLE_NOTICE not in (w._session_notice() or "")
        w.view.sidecar_write_failed = True
        assert SIDECAR_UNWRITABLE_NOTICE in (w._session_notice() or ""), w._session_notice()
    finally:
        w.close()
    print("test_a_failed_timing_line_save_does_not_look_saved OK")


def test_the_reporter_shows_once_and_never_off_the_gui_thread():
    """§3.6, measured before it was written. The shipped hook had no latch, no thread check, and
    `threading.excepthook` was never installed:

        five raising ticks     -> 5 dialogs built (one per raise)
        threading.Thread raise -> sys.excepthook saw NOTHING, 0 dialogs
        the hook on a QThread  -> the QMessageBox was built on "Dummy-1", not the GUI thread

    `_tick` runs at 30 Hz and `exec()` spins a NESTED event loop, so a slot that raises every tick
    re-enters the hook every 33 ms while its own modal is up — a stack of dialogs over an app the
    user cannot reach. And a QWidget constructed off the GUI thread is Qt undefined behaviour: the
    handler that exists to report a crash must not be the thing that causes one (the #224 class).

    Three refusals, each of which must LOG rather than go quiet."""
    import logging
    import threading as _threading

    from PySide6.QtCore import QThread

    from studio import app as studio_app

    built: list[str] = []
    reenter = [0]

    def _fake_show(exc_type, exc, tb):
        built.append(_threading.current_thread().name)
        # model the nested event loop: two more ticks raise while this dialog is up
        if reenter[0] < 2:
            reenter[0] += 1
            for _ in range(2):
                try:
                    raise ValueError("tick blew up")
                except ValueError:
                    studio_app._excepthook(*sys.exc_info())
        return None

    orig_show = studio_app._show_error_report
    orig_reported = set(studio_app._REPORTED)
    studio_app._show_error_report = _fake_show
    logs: list[str] = []

    class _Catch(logging.Handler):
        def emit(self, record):
            logs.append(record.getMessage())

    handler = _Catch()
    studio_app._log.addHandler(handler)
    try:
        studio_app._REPORTED.clear()
        for _ in range(5):
            try:
                raise ValueError("tick blew up")
            except ValueError:
                studio_app._excepthook(*sys.exc_info())
        assert len(built) == 1, (f"the cascade is back: {len(built)} dialogs for one repeating "
                                 f"failure", built)
        assert any("already open" in m for m in logs), logs
        assert any("already been reported" in m for m in logs), logs

        # A DIFFERENT failure still gets its own dialog — suppression is per signature, not a mute.
        try:
            raise KeyError("something else entirely")
        except KeyError:
            studio_app._excepthook(*sys.exc_info())
        assert len(built) == 2, ("a distinct failure must still be reported", built)

        # ...and nothing is ever built off the GUI thread.
        built.clear()
        logs.clear()

        class _Boom(QThread):
            def run(self):
                try:
                    raise RuntimeError("worker blew up")
                except RuntimeError:
                    studio_app._excepthook(*sys.exc_info())

        b = _Boom()
        b.start()
        b.wait(5000)
        assert built == [], ("a QWidget was built off the GUI thread", built)
        assert any("off the GUI thread" in m for m in logs), logs
    finally:
        studio_app._show_error_report = orig_show
        studio_app._log.removeHandler(handler)
        studio_app._REPORTED.clear()
        studio_app._REPORTED.update(orig_reported)
    print("test_the_reporter_shows_once_and_never_off_the_gui_thread OK")


def test_a_plain_thread_reaches_the_reporter_at_all():
    """`threading.excepthook` is installed, and that is the whole point: a raise inside a stdlib
    `threading.Thread` does NOT reach `sys.excepthook` — Python routes it here and the default
    implementation prints to stderr and returns. The video export runs two such threads, and the
    watchdog dying silently takes the export TIMEOUT with it."""
    import logging
    import threading as _threading

    from studio import app as studio_app

    orig_thread_hook = _threading.excepthook
    orig_show = studio_app._show_error_report
    built: list[str] = []
    studio_app._show_error_report = lambda *a: built.append("dialog")
    logs: list[str] = []

    class _Catch(logging.Handler):
        def emit(self, record):
            logs.append(record.getMessage())

    handler = _Catch()
    studio_app._log.addHandler(handler)
    try:
        studio_app.install_excepthook()
        assert _threading.excepthook is studio_app._thread_excepthook

        def _die():
            raise RuntimeError("watchdog died")

        t = _threading.Thread(target=_die, name="export-watchdog")
        t.start()
        t.join(5)
        assert built == [], "a worker thread must never build the dialog"
        assert any("watchdog died" in m and "off the GUI thread" in m for m in logs), logs
    finally:
        _threading.excepthook = orig_thread_hook
        studio_app._show_error_report = orig_show
        studio_app._log.removeHandler(handler)
    print("test_a_plain_thread_reaches_the_reporter_at_all OK")


def test_qt_warnings_go_through_logging_not_an_unread_stderr():
    """Qt's C++ diagnostics (including the "parent is in a different thread" line that IS §3.1's
    signature) went straight to stderr — and in a frozen .app, to nowhere. They are records now."""
    import logging

    from PySide6.QtCore import QtMsgType

    from studio import app as studio_app

    logs: list[tuple[int, str]] = []

    class _Catch(logging.Handler):
        def emit(self, record):
            logs.append((record.levelno, record.getMessage()))

    handler = _Catch()
    studio_app._log.addHandler(handler)
    try:
        studio_app._qt_message_handler(QtMsgType.QtWarningMsg, None, "QObject::setParent: nope")
        studio_app._qt_message_handler(QtMsgType.QtCriticalMsg, None, "something worse")
    finally:
        studio_app._log.removeHandler(handler)
    assert [lvl for lvl, _ in logs] == [logging.WARNING, logging.ERROR], logs
    assert "QObject::setParent" in logs[0][1], logs
    print("test_qt_warnings_go_through_logging_not_an_unread_stderr OK")


def test_excepthook_never_propagates_even_if_dialog_throws():
    """A crashing excepthook is worse than none: if _show_error_report itself throws, the handler
    must swallow it and fall back to the default hook, never letting the failure propagate."""
    from studio import app as studio_app

    orig_show = studio_app._show_error_report

    def _boom(*a):
        raise RuntimeError("dialog blew up")
    studio_app._show_error_report = _boom
    try:
        try:
            raise ValueError("original error")
        except ValueError:
            et, e, tb = sys.exc_info()
        # Must not raise despite _show_error_report throwing (defensive guard).
        studio_app._excepthook(et, e, tb)
    finally:
        studio_app._show_error_report = orig_show
    print("test_excepthook_never_propagates_even_if_dialog_throws OK")


if __name__ == "__main__":
    # Hang watchdog (permanent CI hardening): this file is full of Qt/event-loop tests, where a
    # regression can hang the whole run, and ctest buffers a test's stdout/stderr until it ENDS —
    # so a bare job-limit cancel surfaces nothing. Dump every thread's stack at 180 s (clear of the
    # ~110 s legit test_export_video, so zero noise on healthy runs); the dump lands in the buffer
    # that `ctest --timeout` flushes when it kills the hang, pinpointing the stuck test + thread.
    # exit=False: a pure no-op on the fast path. (This is what root-caused the original C1 hang.)
    faulthandler.enable()
    faulthandler.dump_traceback_later(180, repeat=True, exit=False)
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        print(f"START {t.__name__}", flush=True)  # breadcrumb: the last START before a hang names it
        t()
        print(f"ok  {t.__name__}", flush=True)
    print(f"\nALL {len(tests)} STUDIO FEATURE TESTS PASSED", flush=True)
