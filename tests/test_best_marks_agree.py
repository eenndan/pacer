"""ONE "SESSION BEST" RULE, ON EVERY SURFACE THAT MARKS ONE.

Three surfaces put the SAME ★ on the SAME quantity and answered "is this the best?" three
different ways. Nothing failed; the app simply marked different cells on different pages.

  * THE SPLIT ★. `stats.SplitMatrix.is_best` compares what the reader is SHOWN — both values
    rounded to `MATRIX_DECIMALS` — because a column minimum can tie at print with a cell a
    thousandth slower. The Laps tab printed the same split to the same 2 dp and compared the raw
    doubles at 1e-9. MEASURED on the owner's D24 0062 (65 valid laps), while interior boundaries
    still snapped to a fix (which made ties commoner): with five sector lines the Stats grid
    stars 18 cells and the Laps tab stars 13 — five cells whose printed text is IDENTICAL to a
    starred neighbour's wear the mark on one page and nothing on the other (S4 prints 11.40 on
    laps 20, 42, 43, 46 and 51; only lap 51's double is 11.399). With three lines it is 8 vs 6.
    On the 0060 pair the two agree at 1, 3 and 5 lines — one recording alone would have
    "proved" the exact compare safe.

  * THE CORNER ★. The Corners page marks a session-best corner time the same exact-float way
    and prints it to the same 2 dp. MEASURED on 0062: C1's best is 2.7478 and laps 34, 42 and
    51 all print 2.75, but only lap 34 is starred; C6's best is 5.5595 and laps 44 and 53 both
    print 5.56, only 53 starred. The page shows one lap at a time, so the contradiction is
    served to the reader as they step through laps.

  * THE EXPORTED REPORT'S BEST-LAP CUE. On PROVISIONAL timing (an auto-fitted, unconfirmed
    start line — the state every unknown circuit loads in) the app withholds the best-lap
    authority everywhere: `lap_table._apply_highlights` drops the green row AND the ★,
    `stats_panel._refresh_lap_table` drops the ★, and the share card refuses to render at all.
    `export_data.write_report_html` painted `class="best"` on that row and named the lap in its
    meta table, with a comment claiming it read "like the app's table". Three surfaces withhold
    it, one asserts it.

Pure Qt / pure Python on fake sessions (no pacer, no telemetry file).
Run: python tests/test_best_marks_agree.py
"""
import os
import sys
from types import SimpleNamespace

_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, _REPO)

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _qtapp import themed_app  # noqa: E402

_APP = themed_app()

from studio import data_quality  # noqa: E402
from studio import stats as stats_service  # noqa: E402
from studio.lap_table import (  # noqa: E402
    BEST_SECTOR_MARK,
    COLUMNS,
    LAP_ROLE,
    CornerTable,
    LapTable,
)

# Two laps tie at print in S1 and two more in S2, each pair split by a thousandth — the shape
# measured on a real recording (see the module docstring's D24 numbers). Five laps is
# stats.MATRIX_MIN_LAPS, the fewest the Stats grid will render.
_SPLITS = {
    0: [33.800, 36.200],
    1: [33.801, 36.500],
    2: [34.200, 36.201],
    3: [34.500, 36.900],
    4: [34.900, 37.000],
}


class _FakeSplitSession:
    """The read surface LapTable.refresh() touches, with one sector line -> 2 S-columns."""

    timing_verified = True
    timing_quality = data_quality.TimingQuality()

    def lap_rows(self):
        return [{"idx": i, "time": 70.0 + i, "dist": 1000.0, "entry": 50.0}
                for i in sorted(_SPLITS)]

    def sector_count(self):
        return 1

    def effective_sector_count(self):
        return 1

    def consistency_lap_ids(self):
        return sorted(_SPLITS)

    def lap_sector_splits(self, lap_id):
        return list(_SPLITS[lap_id])

    def session_best_splits(self):
        n = len(_SPLITS[0])
        return [min(sp[i] for sp in _SPLITS.values()) for i in range(n)]

    def theoretical_best(self):
        return 68.2

    def best_rolling_lap(self):
        return 68.3

    def best_lap_id(self):
        return 0

    def dropout_lap_ids(self):
        return set()


def _table_star_cells(table, n_splits):
    """{(lap_id, column)} for every S-split cell the Laps tab has marked ★."""
    tb = table.table
    out = set()
    for r in range(tb.rowCount()):
        lap_id = int(tb.item(r, 0).data(LAP_ROLE))
        for i in range(n_splits):
            item = tb.item(r, len(COLUMNS) + i)
            if item is not None and item.text().endswith(BEST_SECTOR_MARK.strip()):
                out.add((lap_id, i))
    return out


def test_the_laps_tab_and_the_stats_grid_star_the_same_split_cells():
    """The two surfaces render the same laps x sectors grid of the same numbers. Whatever the
    tie rule is, it has to be ONE rule — a cell printed 11.40 beside a starred 11.40 either
    earns the mark on both pages or on neither."""
    sess = _FakeSplitSession()
    ids = sess.consistency_lap_ids()
    matrix = stats_service.split_matrix(
        ids, [sess.lap_sector_splits(i) for i in ids],
        columns=sess.effective_sector_count() + 1)
    assert matrix is not None
    grid = {(matrix.lap_ids[r], c)
            for r in range(len(matrix.lap_ids))
            for c in range(matrix.columns)
            if matrix.is_best(r, c)}
    # The fixture is only meaningful if it actually contains ties at print.
    assert len(grid) > matrix.columns, grid

    table = LapTable(sess)
    table.resize(900, 320)
    table.show()
    _APP.processEvents()
    table.refresh()
    _APP.processEvents()
    tab = _table_star_cells(table, 2)

    assert tab == grid, f"Laps tab starred {sorted(tab)}, Stats grid starred {sorted(grid)}"
    # ...and every starred cell's printed text really is the column's printed best, so the
    # assertion above cannot be satisfied by marking nothing.
    for lap_id, c in sorted(grid):
        shown = f"{_SPLITS[lap_id][c]:.2f}"
        best = f"{min(sp[c] for sp in _SPLITS.values()):.2f}"
        assert shown == best, (lap_id, c, shown, best)
    print("test_the_laps_tab_and_the_stats_grid_star_the_same_split_cells OK")


# Three laps whose C1 time prints 2.75 but whose doubles differ in the third decimal — the C1
# shape measured on D24 0062, where the best is 2.7478 and two other laps print the same 2.75.
_CORNER_TIMES = {0: 2.7478, 1: 2.7503, 2: 2.7461, 3: 2.9}


class _FakeCornerSession:
    """One corner, four laps; the session best ties at print with two other laps."""

    def __init__(self):
        self._cl = [SimpleNamespace(label="C1", direction=1, cid=0)]

        def stats_for(lap):
            t = _CORNER_TIMES.get(lap)
            if t is None:
                return []
            return [SimpleNamespace(time=t, delta=t - min(_CORNER_TIMES.values()),
                                    apex_speed=44.9, apex_speed_delta=0.4,
                                    entry_speed=45.7, exit_speed=47.9)]

        self.corners = SimpleNamespace(
            corner_list=lambda: self._cl,
            lap_corner_stats=stats_for,
            corner_session_bests=lambda: [min(_CORNER_TIMES.values())])
        self.driving = SimpleNamespace(lap_corner_grip=lambda lap: [0.77])

    def lap_count(self):
        return len(_CORNER_TIMES)

    def has_reference(self):
        return False

    def reference_label(self):
        return None


def test_a_corner_time_printed_as_the_best_is_marked_as_the_best():
    """The Corners page shows ONE lap, so the reader meets this defect by stepping through laps:
    2.75 wears the ★ on lap 0 and not on lap 2, with nothing on either page to tell them apart."""
    sess = _FakeCornerSession()
    table = CornerTable(sess)
    table.resize(700, 320)
    table.show()
    best = min(_CORNER_TIMES.values())
    marked = []
    for lap, t in sorted(_CORNER_TIMES.items()):
        table.set_lap(lap)
        _APP.processEvents()
        text = table.table.item(0, 1).text()
        assert text.startswith(f"{t:.2f}"), (lap, text)
        if text.endswith(BEST_SECTOR_MARK.strip()):
            marked.append(lap)
    ties = [lap for lap, t in _CORNER_TIMES.items() if f"{t:.2f}" == f"{best:.2f}"]
    assert len(ties) > 1, ties  # the fixture must actually tie at print
    assert sorted(marked) == sorted(ties), f"starred {marked}, printed as the best {ties}"
    print("test_a_corner_time_printed_as_the_best_is_marked_as_the_best OK")


# Lap TIMES that print alike: laps 0, 1 and 2 all print 0:45.000 and lap 1's double is the minimum,
# so it IS the best lap (`best_lap_id`) — with a tie on EACH side of it, lap 0 before and lap 2
# after, so neither order can make a tie the best. Lap 3 prints 0:45.001, a millisecond off: no ★.
# Lap 4 prints 0:45.000 too but carries a GPS dropout, which keeps it out of the bests
# (bests.best_lap_id) — the split ★'s eligibility rule.
_LAP_TIMES = {0: 45.0004, 1: 45.0001, 2: 45.0002, 3: 45.0006, 4: 45.0003}
_TIED, _BEST = {0, 2}, 1


class _FakeTiedLapSession(_FakeSplitSession):
    """`_FakeSplitSession`'s five laps with `_LAP_TIMES` as their times."""

    def lap_rows(self):
        return [{"idx": i, "time": _LAP_TIMES[i], "dist": 1000.0, "entry": 50.0}
                for i in sorted(_LAP_TIMES)]

    def consistency_lap_ids(self):
        return [0, 1, 2, 3]

    def best_lap_id(self):
        return 1

    def dropout_lap_ids(self):
        return {4}


def test_a_lap_time_printed_as_the_best_wears_the_best_mark_and_a_level_gap():
    """The split and corner ★ go on everything that PRINTS as the best (`is_best_at_print`); the
    lap ★ went on the raw minimum only, so 45.0001 and 45.0004 — both printed 0:45.000 — were
    one starred row and one plain one, while the Moments row called them level. A lap whose time
    prints as the best lap's now wears the best mark too (★ and the best-lap ink), and its Δbest
    reads as a level zero. WHICH lap is the best does not move: the Δ reference is still
    `best_lap_id`, and the video ruler marks exactly what the Lap cells mark (`ruler_marks`, its
    one source). A ⚠ lap printing the same time stays unmarked, as its splits do."""
    from PySide6.QtGui import QColor

    from studio import theme
    from studio.lap_table import (
        _DELTA_COL,
        _TIME_COL,
        BEST_LAP_MARK,
        BEST_LAP_TIP,
        DELTA_BAR_ROLE,
        TONE_LEVEL,
    )
    sess = _FakeTiedLapSession()
    table = LapTable(sess)
    table.resize(900, 320)
    table.show()
    _APP.processEvents()
    table.refresh()
    _APP.processEvents()
    tb = table.table
    rows = {int(tb.item(r, 0).data(LAP_ROLE)): r for r in range(tb.rowCount())}
    shown = {lap: tb.item(r, _TIME_COL).text() for lap, r in rows.items()}
    assert {shown[i] for i in (0, 1, 2, 4)} == {"0:45.000"}, shown     # the fixture ties at print
    assert shown[3] == "0:45.001", shown                               # ...and misses by 1 ms
    starred = {lap for lap, r in rows.items() if BEST_LAP_MARK.strip() in tb.item(r, 0).text()}
    assert starred == _TIED | {_BEST}, {lap: tb.item(r, 0).text() for lap, r in rows.items()}
    green = QColor(theme.best_lap_colour())
    inked = {lap for lap, r in rows.items() if tb.item(r, _TIME_COL).foreground().color() == green}
    assert inked == _TIED | {_BEST}, inked
    for lap in _TIED:
        gap = tb.item(rows[lap], _DELTA_COL)
        assert gap.text() == "0.000", (lap, gap.text())     # an unsigned zero, never "+0.000"
        bar = gap.data(DELTA_BAR_ROLE)
        assert bar is None or bar[2] == TONE_LEVEL, bar     # never a loss colour
    assert tb.item(rows[3], _DELTA_COL).text() == "+0.001"
    # The best lap is still ONE lap — the raw minimum with a tie either side of it — the Δ
    # reference, and the only one called the session best.
    assert table._best_lap_id == _BEST, table._best_lap_id
    assert tb.item(rows[_BEST], _DELTA_COL).text() not in ("0.000", "+0.000")
    assert tb.item(rows[_BEST], 0).toolTip().startswith(BEST_LAP_TIP), tb.item(rows[_BEST], 0)
    assert table.star_words(_BEST) == "session best"
    level = "level with the best lap (lap 2) at the printed time"
    for lap in _TIED:
        assert table.star_words(lap) == level, table.star_words(lap)
        for col in (0, _TIME_COL):                          # the ★ and the green time alike
            tip = tb.item(rows[lap], col).toolTip()
            assert tip.startswith("★ Level with the best lap (lap 2) at the printed time"), tip
            assert "session best" not in tip.lower(), tip
            assert "Δbest is measured from lap 2" in tip, tip
    assert table.star_words(3) == "" and table.star_words(4) == ""
    assert table.ruler_marks() == {0: "★", 1: "★", 2: "★"}, table.ruler_marks()
    table.close()
    print("test_a_lap_time_printed_as_the_best_wears_the_best_mark_and_a_level_gap OK")


def test_the_exported_laps_table_greens_the_laps_the_laps_tab_stars():
    """The report's Laps table greens the rows the Laps tab stars (`best_lap_mark_ids`): the best
    lap and both laps that print its time, not the 1 ms-slower lap, not the ⚠ lap printing it."""
    import re

    from studio import export_data
    from studio._signal import best_lap_mark_ids
    sess = SimpleNamespace(lap_time=_LAP_TIMES.get, timing_verified=True,
                           lap_warnings=lambda: {4: None}, excluded_lap_rows=list)
    assert best_lap_mark_ids(dict(_LAP_TIMES), _BEST, {4}) == _TIED | {_BEST}
    # The columns the section's notes look up by name (`laps_table` always carries them), empty.
    head = ["lap", "time", "flag", "quality", export_data.INTERPOLATED_COLUMN]
    rows = [(i, [str(i + 1), f"{t:.3f}", "", "", ""]) for i, t in sorted(_LAP_TIMES.items())]
    html_rows = "".join(export_data._laps_section(sess, head, rows, _BEST))
    green = {int(m) - 1 for m in re.findall(r'<tr class="best"><td>(\d+)</td>', html_rows)}
    assert green == _TIED | {_BEST}, green
    # provisional timing names no best lap, so nothing is green
    none = "".join(export_data._laps_section(sess, head, rows, None))
    assert 'class="best"' not in none
    print("test_the_exported_laps_table_greens_the_laps_the_laps_tab_stars OK")


class _FakeUnmatchedCornerSession(_FakeCornerSession):
    """C4: the same one-corner laps, with lap 2 — the quickest double, 2.7461 — and a planted lap 4,
    quicker still at print (2.60), both INTERPOLATED on track: lap 2 at its entry, lap 4 at its
    exit. The session best counts matched corners only (CornerModel.corner_session_bests), so it
    is lap 0's 2.7478."""

    TIMES = {**_CORNER_TIMES, 4: 2.60}
    EDGES = {2: [False, True], 4: [True, False]}      # (entry, exit); every other lap matched

    def __init__(self):
        super().__init__()
        times, edges = self.TIMES, self.EDGES

        def stats_for(lap):
            t = times.get(lap)
            if t is None:
                return []
            return [SimpleNamespace(time=t, delta=t - 2.7478, apex_speed=44.9,
                                    apex_speed_delta=0.4, entry_speed=45.7, exit_speed=47.9)]

        matched = [t for lap, t in times.items() if lap not in edges]
        self.corners = SimpleNamespace(
            corner_list=lambda: self._cl,
            lap_corner_stats=stats_for,
            lap_edge_resolved=lambda lap: edges.get(lap, [True, True]),
            lap_corner_resolved=lambda lap: [all(edges.get(lap, [True, True]))],
            corner_session_bests=lambda: [min(matched)])

    def lap_count(self):
        return len(self.TIMES)


def test_an_interpolated_corner_is_never_starred_and_reads_as_provisional():
    """The ★ says no matched lap took this corner quicker, and a best that counts only corners
    matched on track makes that false for an interpolated time that prints at or under it — the
    very error a minimum over interpolated windows selects for (on D24 0060 the starred C2, C6 and
    C8 times were 0.53, 0.41 and 0.29 s quicker than those laps' own line crossings). So an
    interpolated corner is never starred, and each value read off an interpolated edge is shown in
    the provisional tier with the reason on hover — the treatment the Stats page's CORNERS BY LAP
    grid gives the cell — at the granularity it is READ at: Time, Δbest, Apex, Δapex and Grip span
    the window and need both edges; Entry and Exit are read at one edge each."""
    from studio.lap_table import PROVISIONAL_COLOR, UNMATCHED_CORNER_TIP, UNMATCHED_EDGE_TIP

    window_cols, entry_col, exit_col = (1, 2, 3, 4, 7), 5, 6
    from studio.units import speed_label

    sess = _FakeUnmatchedCornerSession()
    table = CornerTable(sess)
    table.resize(700, 320)
    table.show()
    unit = speed_label(table._speed_unit)
    marked, muted = [], {}

    def is_muted(item):
        return item.font().italic() and item.foreground().color() == PROVISIONAL_COLOR

    for lap in sorted(sess.TIMES):
        table.set_lap(lap)
        _APP.processEvents()
        if table.table.item(0, 1).text().endswith(BEST_SECTOR_MARK.strip()):
            marked.append(lap)
        muted[lap] = {c for c in range(1, table.table.columnCount())
                      if is_muted(table.table.item(0, c))}
        for c in muted[lap]:
            tip = table.table.item(0, c).toolTip()
            if c == entry_col:
                assert tip == UNMATCHED_EDGE_TIP.format(label="C1", edge="entry", unit=unit), tip
            elif c == exit_col:
                assert tip == UNMATCHED_EDGE_TIP.format(label="C1", edge="exit", unit=unit), tip
            else:
                assert tip == UNMATCHED_CORNER_TIP.format(label="C1"), tip
    # Both interpolated laps print at or under the best (the fixture must make that true)...
    assert all(round(sess.TIMES[lap], 2) <= 2.75 for lap in sess.EDGES)
    # ...and neither is starred, while the matched laps that tie at print still are.
    assert marked == [0, 1], f"starred {marked}; interpolated laps are {sorted(sess.EDGES)}"
    assert muted[2] == {*window_cols, entry_col}, ("lap 2: entry interpolated", muted[2])
    assert muted[4] == {*window_cols, exit_col}, ("lap 4: exit interpolated", muted[4])
    assert all(not muted[lap] for lap in sess.TIMES if lap not in sess.EDGES), muted
    table.hide()
    print("test_an_interpolated_corner_is_never_starred_and_reads_as_provisional OK")


class _FakeExcludedSession:
    """A session whose start/finish line mis-segments: some laps are valid, some are banded out,
    and some crossings never cleared the coarse gate at all. Modelled on the D24 0060 pair with
    the line dragged 15 % round the lap — 81 crossings found, 33 valid, 36 excluded."""

    timing_verified = True
    timing_quality = data_quality.TimingQuality()

    N_FOUND, N_VALID, N_EXCLUDED = 81, 33, 36

    def lap_rows(self):
        return [{"idx": i, "time": 70.0, "dist": 1000.0, "entry": 50.0}
                for i in range(self.N_VALID)]

    def excluded_lap_rows(self):
        return [{"idx": self.N_VALID + i, "time": 59.0, "dist": 536.0, "entry": 40.0}
                for i in range(self.N_EXCLUDED)]

    def excluded_lap_ids(self):
        return [self.N_VALID + i for i in range(self.N_EXCLUDED)]

    def valid_lap_ids(self):
        return list(range(self.N_VALID))

    def lap_count(self):
        return self.N_FOUND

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


def test_both_surfaces_count_the_excluded_laps_out_of_the_same_total():
    """The Laps strip and the Stats DATA TRUST card state the same fact about the same
    segmentation. The strip divided by valid+excluded and the card by the laps the segmenter
    FOUND, so on every D24 start-line placement that produced excluded laps the two printed
    different totals — 69 against 81 at the worst, on one recording, at the same instant.

    Both then divided by `lap_count()`, which counts the crossings too brief to be a lap: "19 of
    the 22 laps found — 2 excluded" on MK_18_09, where 19 + 2 = 21 (LOOK-6, QA 2026-09-26). The
    shared count is now the LAPS, valid + excluded, and the leftover crossings are named as
    crossings on the strip (the card says the same sentence: test_lap_closure) — all but the last
    piece, which the final crossing opens and never closes (`_signal.closed_lap_ids`): MK_18_09's
    22nd was that piece."""
    sess = _FakeExcludedSession()
    table = LapTable(sess)
    table.resize(900, 320)
    table.show()
    table.refresh()
    _APP.processEvents()
    headline = table._excluded_header.text()
    assert str(sess.N_EXCLUDED) in headline, headline
    # The card's denominator, verbatim from stats_trust.TrustSection.refresh: the laps.
    laps = sess.N_VALID + sess.N_EXCLUDED
    assert f"of {laps} laps found" in headline, (
        f"the Laps strip says {headline!r}; the DATA TRUST card says "
        f"'{sess.N_VALID} of the {laps} laps found'")
    brief = sess.N_FOUND - 1 - laps
    note = table._excluded_note.text()
    assert f"{brief} other start/finish crossings were too brief" in note, note
    print("test_both_surfaces_count_the_excluded_laps_out_of_the_same_total OK")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} BEST-MARK AGREEMENT TESTS PASSED", flush=True)
