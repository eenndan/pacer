"""The "inspect this number" PANEL: that it renders a `Provenance` faithfully, and that the
three surfaces that open it agree about when they may.

Two halves, and the split mirrors the feature's own architecture:

  * THE RENDERER, over a hand-built `Provenance` with no Session, no pacer and no telemetry
    file — which is itself the assertion that `provenance_panel` is a renderer. If this half
    needed a recording to run, the panel would be reaching for data it has no business knowing.
  * THE MENUS, on the REAL widgets, over the REAL synthetic recording: the lap table's Time and
    S-split columns and the CORNERS table's Best cell offer the item; every other cell does not.
    A context menu is where "three numbers, honestly" is either true or a slogan.

Offscreen Qt. Run: QT_QPA_PLATFORM=offscreen python
tests/test_provenance_panel.py
"""
import ast
import os
import sys

import numpy as np

_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, _REPO)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from _qtapp import themed_app  # noqa: E402

# The lifetime test builds CentralViews over /tmp names: the inert player, never a real decoder
# (it tests panels, not video; set, never popped, so the file stays out of test-ciworld).
os.environ.setdefault("PACER_NO_MEDIA", "1")

_APP = themed_app()            # module scope, BEFORE any widget: the SHIPPING theme

from PySide6.QtCore import QPoint, Qt  # noqa: E402
from PySide6.QtWidgets import QLabel, QMenu, QTableWidget  # noqa: E402
from test_provenance import _session, _with_sectors  # noqa: E402

from studio import provenance, provenance_panel  # noqa: E402
from studio.lap_table import COLUMNS, LapTable  # noqa: E402
from studio.stats_panel import StatsView  # noqa: E402
from studio.widgets import NUM_ROLE  # noqa: E402


def _fake_provenance(rows: int = 3) -> provenance.Provenance:
    """A `Provenance` built by hand — no Session anywhere. Every field populated so the renderer
    has to walk all of them."""
    n = rows
    fixes = provenance.LapFixes(
        index=np.arange(n, dtype=float),
        times=100.0 + 0.1 * np.arange(n),
        dists=np.arange(n, dtype=float) * 5.0,
        lats=52.0 + 1e-5 * np.arange(n),
        lons=-0.75 + 1e-5 * np.arange(n),
        speeds=np.full(n, 20.0),
        fix=np.full(n, 3.0),
        dop=np.full(n, 1.25),
    )
    # A window that admits every row but the first and last, so the table carries both RAW rows
    # and the BRACKET rows on either side of the boundaries — the shape the real builders produce.
    return provenance.sector_split(
        lap_id=2, sector=0, of=3, value=0.2, fmt="{:.2f}".format, fixes=fixes,
        d0=1.0, d1=float((n - 2) * 5.0), clock="gps9_trueclock")


# ---------------------------------------------------------------------------- the renderer
def test_the_panel_needs_nothing_but_a_provenance():
    """Built from a bare value object: no Session, no pacer, no file. That is the contract the
    module doc claims, and it is only true if this test can run at all."""
    panel = provenance_panel.ProvenancePanel(_fake_provenance())
    assert panel.prov.value == 0.2
    assert panel.windowTitle().endswith(panel.prov.title)
    panel.close()
    print("test_the_panel_needs_nothing_but_a_provenance OK")


def test_the_panel_shows_the_displayed_value_the_method_and_the_window():
    """The four facts the brief asks for, each asserted on the LIVE label text rather than on the
    value object — a panel that held the right data and painted none of it would pass a
    value-level check and fail the user."""
    prov = _fake_provenance()
    panel = provenance_panel.ProvenancePanel(prov)
    text = " ".join(w.text() for w in panel.findChildren(QLabel))
    assert prov.formatted in text, "the displayed value must be on the panel"
    assert prov.method in text, "the one-sentence method must be on the panel"
    assert prov.window.label() in text, "the exact window must be on the panel"
    assert f"N = {prov.n}" in text, "N must be on the panel"
    assert prov.residual_note() in text, "the re-derivation must be on the panel"
    for line in prov.quality.lines():
        assert line in text, f"missing fix-quality line: {line}"
    panel.close()
    print("test_the_panel_shows_the_displayed_value_the_method_and_the_window OK — value, "
          "method, window, N, quality and the re-derivation all painted")


def test_every_row_reaches_the_grid_and_says_what_it_is():
    """The rows are the point. Each one is rendered through the value object's own formatter, so
    the grid cannot round differently from the CSV's source."""
    prov = _fake_provenance(rows=4)
    panel = provenance_panel.ProvenancePanel(prov)
    grid = panel.findChildren(QTableWidget)[0]
    assert grid.rowCount() == len(prov.samples.rows)
    assert grid.columnCount() == len(provenance.FIX_COLUMNS)
    for r in range(grid.rowCount()):
        for c in range(grid.columnCount()):
            assert grid.item(r, c).text() == prov.samples.cell(r, c), (r, c)
    role = provenance.FIX_COLUMNS.index("role")
    painted = {grid.item(r, role).text() for r in range(grid.rowCount())}
    assert provenance.RAW in painted and provenance.BRACKET in painted, painted
    panel.close()
    print(f"test_every_row_reaches_the_grid_and_says_what_it_is OK — {grid.rowCount()} rows x "
          f"{grid.columnCount()} columns, roles {sorted(painted)}")


def test_a_long_table_is_truncated_on_screen_but_never_in_the_csv():
    """A lap's fix table is ~686 rows and Qt builds every item eagerly, so the grid is capped —
    but the CLIPBOARD is the escape hatch and capping it too would make the panel a nicer way of
    losing data. The cap is stated on screen rather than applied silently."""
    prov = _fake_provenance(rows=provenance_panel.MAX_ROWS + 25)
    panel = provenance_panel.ProvenancePanel(prov)
    grid = panel.findChildren(QTableWidget)[0]
    assert grid.rowCount() == provenance_panel.MAX_ROWS
    text = " ".join(w.text() for w in panel.findChildren(QLabel))
    assert str(len(prov.samples.rows)) in text, "the panel must say how many rows there really are"
    csv = panel.copy_csv()
    assert csv.count("\n") > len(prov.samples.rows), "the CSV carries every row"
    # The row the GRID never drew is in the clipboard, addressed by its own track row number.
    last = prov.samples.rows[-1]
    assert any(line.startswith(f"{last[0]},") for line in csv.splitlines()), last[0]
    assert len(prov.samples.rows) > provenance_panel.MAX_ROWS
    panel.close()
    print(f"test_a_long_table_is_truncated_on_screen_but_never_in_the_csv OK — grid capped at "
          f"{provenance_panel.MAX_ROWS}, CSV carried all {len(prov.samples.rows)}")


def test_the_title_names_its_recording_and_the_copy_is_unchanged():
    """W57: the title read "Pacer Studio — Lap 18 · lap time" — which recording, it did not say.
    Stamped by a Session, it ends in the recording EXACTLY as the main window's title names it
    (`StudioWindow._label_for`, the title's own helper: "recording 0060 · 2 chapters", "hero6.mp4"
    with its extension); unstamped, it is the headline alone. `prov.title` and the copied CSV are
    the same either way (the CSV's "recording" row is the stem, not the label)."""
    from types import SimpleNamespace

    from studio.app import StudioWindow
    from studio.session import Session
    bare = _fake_provenance()
    head = f"{provenance_panel.APP_NAME} — {bare.title}"
    gopro = ["/r/GX010060.MP4", "/r/GX020060.MP4"]
    cases = ((None, None),
             (SimpleNamespace(chapters=[SimpleNamespace(path=p) for p in gopro]),
              gopro[0]),
             (None, "/r/hero6.mp4"))
    titles = []
    for chapter_list, video in cases:
        chapter_map = None if chapter_list is None else SimpleNamespace(chapters=chapter_list.chapters)
        double = SimpleNamespace(chapters=chapter_map, video_path=video, timing_verified=True)
        double._recording_stem = lambda d=double: Session._recording_stem(d)
        double._recording_label = lambda d=double: Session._recording_label(d)
        prov = Session._stamped(double, bare)
        window = StudioWindow._label_for(double, [video] if video else [])
        panel = provenance_panel.ProvenancePanel(prov)
        try:
            want = f"{head} · {window}" if window else head
            assert panel.windowTitle() == want, (video, panel.windowTitle(), window)
            titles.append(panel.windowTitle())
            assert panel.prov.title == bare.title
            assert panel.copy_csv() == prov.to_csv()
            assert panel.copy_csv().splitlines()[0] == f"pacer provenance,{bare.title}"
        finally:
            panel.close()
    assert titles == [head, f"{head} · recording 0060 · 2 chapters", f"{head} · hero6.mp4"], titles
    print("test_the_title_names_its_recording_and_the_copy_is_unchanged OK")


def test_copy_as_csv_returns_what_it_puts_on_the_clipboard():
    """The button's whole job. Returned as well as copied so this can assert what a user would
    paste — an offscreen platform may have no clipboard at all, and the text is the claim."""
    prov = _fake_provenance()
    panel = provenance_panel.ProvenancePanel(prov)
    text = panel.copy_csv()
    assert text == prov.to_csv()
    assert text.startswith("pacer provenance,")
    assert "Copied" in panel.copy_button.text(), panel.copy_button.text()
    panel.close()
    print("test_copy_as_csv_returns_what_it_puts_on_the_clipboard OK")


def test_open_for_declines_a_number_it_cannot_explain():
    """`open_for(None)` opens nothing. One entry point, so a degenerate lap fails the same way on
    all three surfaces instead of three call sites inventing three error dialogs."""
    assert provenance_panel.open_for(None) is None
    print("test_open_for_declines_a_number_it_cannot_explain OK")


# -------------------------------------------------------------------------------- the menus
def _spy_menus(*modules):
    """Swap each surface module's `QMenu` for a recorder whose `exec()` returns at once.

    Both context-menu slots end in a modal `menu.exec(...)`. Driven offscreen, a slot that WRONGLY
    opens a menu therefore never returns, and the only symptom is a bare ctest Timeout — the same
    signature as the machine sleeping mid-run (PR #282), naming neither the slot nor the cell. The
    recorder turns "a menu opened" into a value to assert on, in both directions. Returns
    (opened, saved); pass `saved` to `_restore_menus` in a finally."""
    opened = []

    class _Recorder(QMenu):
        def exec(self, *_args, **_kwargs):
            opened.append([a.text() for a in self.actions()])
            return None                     # "dismissed": the slot opens no panel

    saved = [(m, m.QMenu) for m in modules]
    for m in modules:
        m.QMenu = _Recorder
    return opened, saved


def _restore_menus(saved):
    for m, cls in saved:
        m.QMenu = cls


def test_the_lap_table_offers_inspection_on_exactly_the_two_time_columns():
    """Time and the S-splits, and nothing else. `Dist` and `Entry` are real numbers this feature
    has no builder for, and offering the item there would promise an inspection that cannot
    happen — the scope is three numbers and the menu is where that is visible."""
    s = _with_sectors(_session())
    table = LapTable(s)
    table.refresh()
    assert table.table.rowCount() > 0
    offered, declined = [], []
    for c in range(table._n_real_cols()):
        prov = table._provenance_at(0, c)
        (offered if prov is not None else declined).append(c)
    assert offered == sorted(table._inspectable_cols()), (offered, table._inspectable_cols())
    # Lap, Δbest (a difference of two Time cells, each inspectable itself), Dist, Entry
    assert declined == [0, 2, 3, 4], declined
    # The Time cell's provenance really is the lap's, and the S cell's really is that sector's.
    lap_id = table._lap_id(0)
    assert table._provenance_at(0, 1).value == s.lap_time(lap_id)
    assert (table._provenance_at(0, len(COLUMNS)).value
            == s.lap_sector_splits(lap_id)[0])
    print(f"test_the_lap_table_offers_inspection_on_exactly_the_two_time_columns OK — offered "
          f"{offered}, declined {declined}")


def test_the_lap_table_panel_headline_is_the_cell_text():
    """The panel opened from a cell must lead with THAT CELL'S string. If the panel formatted the
    value itself, a cell and its own inspector could disagree in the last digit — which is the
    single worst thing this feature could do."""
    s = _with_sectors(_session())
    table = LapTable(s)
    table.refresh()
    for c in sorted(table._inspectable_cols()):
        for r in range(min(table.table.rowCount(), 3)):
            prov = table._provenance_at(r, c)
            cell = table.table.item(r, c).text().replace(" ★", "")
            assert prov.formatted == cell, (r, c, prov.formatted, cell)
            assert prov.matches_display, (r, c)
    print("test_the_lap_table_panel_headline_is_the_cell_text OK — every Time and S cell agrees "
          "with its own panel, and re-derives to it")


def test_the_lap_table_context_menu_signal_is_wired_and_declines_quietly():
    """The real signal path, not just the helper: a right-click on an inspectable cell reaches
    the menu, and one on a plain cell returns without opening anything. Both are driven here
    because the DECLINE is the half a helper-level test cannot see."""
    from studio import lap_table as lap_table_module

    s = _with_sectors(_session())
    table = LapTable(s)
    table.refresh()
    assert table.table.contextMenuPolicy() == Qt.CustomContextMenu

    def centre(col):
        rect = table.table.visualItemRect(table.table.item(0, col))
        pos = QPoint(rect.center().x(), rect.center().y())
        # the click must land ON that cell, or a "decline" is just a click on nothing
        assert table.table.itemAt(pos) is not None and table.table.itemAt(pos).column() == col
        return pos

    opened, saved = _spy_menus(lap_table_module)
    try:
        table._on_context_menu(centre(2))                       # Dist — not inspectable
        table._on_context_menu(QPoint(-5, -5))                  # nowhere at all
        assert opened == [], f"a context menu opened with nothing to inspect: {opened}"
        table._on_context_menu(centre(1))                       # Time — inspectable
        assert opened == [[provenance_panel.MENU_LABEL]], opened
    finally:
        _restore_menus(saved)
    print("test_the_lap_table_context_menu_signal_is_wired_and_declines_quietly OK")


def test_the_corners_table_offers_inspection_on_the_best_cell_only():
    """The third number. `Median`, `σ` and `Med loss` are numbers the inspector has no builder
    for, so the menu must stay off them."""
    s = _session()
    view = StatsView(s)
    view.refresh()
    table = view.corners.table
    assert table.rowCount() > 0, "the synthetic stadium must produce a CORNERS table"
    assert table.contextMenuPolicy() == Qt.CustomContextMenu
    cid = int(table.item(0, 0).data(NUM_ROLE))
    prov = s.corner_best_provenance(cid)
    assert prov is not None
    assert prov.formatted == table.item(0, 1).text(), (prov.formatted, table.item(0, 1).text())
    # Every other column declines — driven through the real slot, which must simply return.
    from studio import stats_corners as stats_corners_module

    def centre(col):
        rect = table.visualItemRect(table.item(0, col))
        pos = QPoint(rect.center().x(), rect.center().y())
        assert table.itemAt(pos) is not None and table.itemAt(pos).column() == col
        return pos

    opened, saved = _spy_menus(stats_corners_module)
    try:
        for c in range(2, table.columnCount()):
            view.corners._on_context_menu(centre(c))
        assert opened == [], f"the inspect menu opened off the Best cell: {opened}"
        view.corners._on_context_menu(centre(1))                 # the Best cell itself
        assert opened == [[provenance_panel.MENU_LABEL]], opened
    finally:
        _restore_menus(saved)
    print(f"test_the_corners_table_offers_inspection_on_the_best_cell_only OK — C{cid} best "
          f"{prov.formatted!r} matches its cell; {table.columnCount() - 2} other columns decline")


# What a driver must be told about the corner match since #335, in the words the surfaces use. The
# 3 m is judged with each lap's receiver drift taken out, the trace is moved RIGIDLY (which is why a
# different racing line is not cancelled with it), and the best lap's edge moves SIDEWAYS only —
# the fastest lap stays the reference and the corner stays where it was along the track.
DRIFT_STORY = ("drift is taken out", "as one piece", "sideways", "the line it drove")


def test_every_surface_that_explains_the_corner_match_says_the_drift_is_taken_out():
    """W1. The CORNERS table's Best and the panel that explains it show ONE quantity, and both said
    a corner edge counts when it is "matched to your best lap's line" (the grid: "within 3 m").
    Still true after #335, but not the whole story: the match now judges each lap's line with the
    receiver's drift removed first, which is most of why D24 0060's matched share rose (the figure
    lives in #335, not here). A reader of the old sentence concludes that a muted cell means they
    drove 3 m off their best line, and that GPS scatter alone can mute one — no longer so.

    Driven on the REAL widgets over the REAL synthetic recording: the Stats page's three table
    tooltips that describe the match, a muted CORNERS BY LAP cell's own hover, and the provenance
    panel opened on a CORNERS Best. The story must be on every one, and the sentence that tells it
    must be the SAME sentence everywhere — one author, so the two surfaces cannot split again."""
    from studio import corners, stats

    s = _session()
    # The sentence describes something that RAN on this fixture, not a code path it never reaches.
    assert s.corners.geometry() is not None, "the fixture no longer fits a session geometry"

    view = StatsView(s)
    view.refresh()
    tips = {"CORNERS": view.corners.table.toolTip(),
            "STRAIGHTS": view.straights.table.toolTip(),
            "CORNERS BY LAP": view.corner_grid_table.toolTip()}
    cid = int(view.corners.table.item(0, 0).data(NUM_ROLE))
    prov = s.corner_best_provenance(cid)
    assert prov is not None
    panel = provenance_panel.ProvenancePanel(prov)
    tips["provenance panel"] = " ".join(w.text() for w in panel.findChildren(QLabel))
    panel.close()
    for where, text in tips.items():
        missing = [p for p in DRIFT_STORY if p not in text]
        assert not missing, f"{where} does not say the receiver's drift is taken out {missing}: {text}"
        assert provenance.CORNER_MATCH_DRIFT in text, f"{where} re-words the one sentence: {text}"
    assert prov.method.count(provenance.CORNER_MATCH_DRIFT) == 1, prov.method

    # A MUTED cell's own hover quotes the 3 m, so it must say what the 3 m is judged on. It says so
    # unhedged, which is only true because the grid never draws below a lap count the drift fit
    # always has — pinned here, so the clause cannot quietly go false.
    assert stats.MATRIX_MIN_LAPS >= corners.DRIFT_MIN_LAPS, (stats.MATRIX_MIN_LAPS,
                                                              corners.DRIFT_MIN_LAPS)
    real = s.corners.lap_corner_resolved
    muted_lap = next(i for i in s.consistency_lap_ids() if i != s.best_lap_id())
    s.corners.lap_corner_resolved = lambda lap: [ok and lap != muted_lap for ok in real(lap)]
    try:
        view.refresh()
    finally:
        s.corners.lap_corner_resolved = real
    grid = view.corner_grid_table
    hovers = [grid.item(r, c).toolTip() for r in range(grid.rowCount())
              for c in range(1, grid.columnCount() - 1)
              if grid.item(r, c) is not None and grid.item(r, c).toolTip().startswith("Not marked: on lap ")]
    assert hovers, "planting an unmatched lap produced no muted cell to hover"
    want = (f"within {corners.SPATIAL_MATCH_MAX_M:g} m, even with the GPS receiver's drift taken "
            "out,")
    wrong = [h for h in hovers if want not in h]
    assert not wrong, f"a muted cell quotes the 3 m without saying what it is judged on: {wrong[0]}"
    view.hide()
    print(f"test_every_surface_that_explains_the_corner_match_says_the_drift_is_taken_out OK — "
          f"{len(tips)} surfaces carry one sentence, {len(hovers)} muted cell(s) say what 3 m means")


def test_the_surfaces_use_one_menu_label():
    """Two context menus, one string. Three wordings for one action is how a feature stops looking
    like one feature — so the label is checked the way the design guards check a token: no call
    site may carry it as a STRING LITERAL (an AST walk, so the prose that quotes it in a comment
    or a docstring is not mistaken for a re-typing)."""
    import ast
    literals, references = [], 0
    for name in ("lap_table", "stats_corners"):
        path = os.path.join(_REPO, "studio", name + ".py")
        tree = ast.parse(open(path, encoding="utf-8").read(), filename=path)
        for node in ast.walk(tree):
            if isinstance(node, ast.Constant) and isinstance(node.value, str) \
                    and "Inspect this number" in node.value and not _is_docstring(tree, node):
                literals.append((name, node.lineno))
            if isinstance(node, ast.Attribute) and node.attr == "MENU_LABEL":
                references += 1
    assert not literals, f"the menu label is re-typed at {literals} instead of read from the module"
    assert references == 2, references
    print(f"test_the_surfaces_use_one_menu_label OK — {references} call sites, 0 re-typings")


def _is_docstring(tree, node) -> bool:
    """True when this string Constant is a module/class/function docstring — prose about the
    label, not a use of it."""
    for parent in ast.walk(tree):
        if isinstance(parent, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)):
            body = getattr(parent, "body", [])
            if body and isinstance(body[0], ast.Expr) and body[0].value is node:
                return True
    return False


# ---------------------------------------------------------------------- the panel's lifetime
# A panel states ONE number of ONE recording under ONE set of timing lines, and its title never
# names the recording. Parented to the window it outlived every view: open another recording and
# the old "Lap 1 · lap time" stayed on screen over a session with its own lap 1 (Copy as CSV still
# copying the old figure); commit a start-line drag and it kept the pre-drag time. Closed, not
# refreshed (the ruling): when the view that stated it goes, or its lines are edited, it goes.
def test_a_provisional_number_says_its_line_is_unconfirmed():
    """On an auto-fitted start/finish line every lap is cut at a line nobody placed, and the copied
    CSV already says so in its `timing` row (`provenance.PROVISIONAL_TIMING`). The panel itself
    re-derived 0:44.951 "exact, bit for bit" (true) and said nothing of it. It now states the CSV's
    own words under the value, for all three numbers it explains: a lap time and a split through
    the Laps table's real right-click slot, a corner best through `open_for` as the CORNERS table
    calls it. On verified timing the panel goes from the value straight to its method, as before.
    One session, its confirmation flipped: the flag `set_timing_lines` sets on a hand-placed line."""
    from studio import lap_table as lap_table_module
    from studio.lap_table import _TIME_COL

    def texts(panel):
        return [lb.text() for lb in panel.findChildren(QLabel)]

    s = _with_sectors(_session())
    cid = s.corners.corner_list()[0].cid
    saved = _pick_inspect(lap_table_module)
    try:
        table = LapTable(s)
        table.refresh()
        seen = {}
        for verified in (True, False):
            s._timing_user_confirmed = verified        # placed by hand, or left auto-fitted
            assert s.timing_verified is verified
            for entry in ("lap time", "split", "corner best"):
                before = set(_live_panels())
                if entry == "corner best":
                    provenance_panel.open_for(s.corner_best_provenance(cid), table)
                else:
                    col = _TIME_COL if entry == "lap time" else len(COLUMNS)
                    _inspect_cell(table.table, 0, col, table._on_context_menu)
                (panel,) = [p for p in _live_panels() if p not in before]
                got = texts(panel)
                assert panel.prov.provisional is not verified, entry
                if verified:
                    # the value, then straight to the method: nothing added
                    assert got[1] == panel.prov.method, (entry, got[:3])
                    assert all("provisional" not in t.lower() for t in got[:3]), (entry, got[:3])
                else:
                    note = got[1]
                    assert note == ("Provisional timing: this recording's start/finish line was "
                                    "auto-fitted and not confirmed, and every lap is cut at it, "
                                    "so this number can change when the line is moved."), note
                    # the panel and the CSV it copies say one thing
                    assert note[:-1].lower() in panel.prov.to_csv().lower(), entry
                    assert got[:1] + got[2:] == seen[entry], entry   # nothing else moved
                    # At the panel's narrowest the note wraps inside it, never cut off.
                    panel.resize(panel.minimumWidth(), panel.height())
                    _APP.processEvents()
                    label = [lb for lb in panel.findChildren(QLabel) if lb.text() == note][0]
                    body = label.parentWidget()
                    assert label.width() <= body.width(), (label.width(), body.width())
                    line = label.fontMetrics().height()
                    assert label.height() >= 2 * line, (label.height(), line)
                seen[entry] = got
                panel.close()
        table.deleteLater()
    finally:
        _restore_menus(saved)
    assert not [p for p in _live_panels() if p.isVisible()]
    print("test_a_provisional_number_says_its_line_is_unconfirmed OK")


def _pick_inspect(*modules):
    """`_spy_menus`' twin that CHOOSES the item, so the real slot really opens the panel."""
    class _Picker(QMenu):
        def exec(self, *_args, **_kwargs):
            return self.actions()[0]

    saved = [(m, m.QMenu) for m in modules]
    for m in modules:
        m.QMenu = _Picker
    return saved


def _live_panels() -> list:
    """Every ProvenancePanel still in existence once the deferred deletes have run — a panel that
    is merely hidden, or closed but leaking, still counts."""
    from PySide6.QtCore import QCoreApplication, QEvent
    for _ in range(2):
        QCoreApplication.sendPostedEvents(None, QEvent.Type.DeferredDelete)
        _APP.processEvents()
    return [w for w in _APP.topLevelWidgets() if isinstance(w, provenance_panel.ProvenancePanel)]


def _inspect_cell(table, row: int, col: int, slot) -> None:
    pos = table.visualItemRect(table.item(row, col)).center()
    assert table.itemAt(pos) is not None and table.itemAt(pos).column() == col
    slot(pos)


def _shifted(seg, metres: float):
    """`seg` moved `metres` along its own normal — along the track: a start-line drag."""
    dx, dy = seg.x2 - seg.x1, seg.y2 - seg.y1
    n = (dx * dx + dy * dy) ** 0.5
    ox, oy = -dy / n * metres, dx / n * metres
    return type(seg)(seg.x1 + ox, seg.y1 + oy, seg.x2 + ox, seg.y2 + oy)


def test_an_inspect_panel_closes_with_its_recording_and_its_timing_lines():
    """Through the REAL right-click slots on a REAL CentralView in a window, and the window's own
    `_dispose_view` (what opening another recording, a reload and Load full recording all run
    before the swap): A's panels — two lap times and a CORNERS Best — are gone, not hidden; a
    panel opened on B afterwards works; a committed start-line move on B closes B's panel."""
    from PySide6.QtWidgets import QMainWindow

    from studio import lap_table as lap_table_module
    from studio import stats_corners as stats_corners_module
    from studio.app import StudioWindow
    from studio.central_view import CentralView
    from studio.lap_table import _TIME_COL
    from studio.stats_corners import _CORNER_BEST_COL

    assert _live_panels() == [], "a panel from an earlier test is still alive"
    win = QMainWindow()
    win.resize(1280, 800)
    saved = _pick_inspect(lap_table_module, stats_corners_module)
    try:
        a = _session()
        win.view = CentralView(a, ["/tmp/pacer-prov-a.MP4"], sidecar_path=None, parent=win)
        win.setCentralWidget(win.view)
        win.show()
        laps = win.view.table
        _inspect_cell(laps.table, 0, _TIME_COL, laps._on_context_menu)
        _inspect_cell(laps.table, 1, _TIME_COL, laps._on_context_menu)
        corners = win.view._stats.corners
        corners_table = corners.table
        if corners_table.rowCount() == 0:          # the Stats page fills when it is shown
            win.view._stats.refresh()
        _inspect_cell(corners_table, 0, _CORNER_BEST_COL, corners._on_context_menu)
        open_a = [p for p in _live_panels() if p.isVisible()]
        assert len(open_a) == 3, [p.windowTitle() for p in open_a]
        stated = open_a[0].prov.formatted

        # "Open B": the window's own teardown of the outgoing view, then the swap.
        StudioWindow._dispose_view(win)
        assert win.view is None
        assert not [p for p in _APP.topLevelWidgets()
                    if isinstance(p, provenance_panel.ProvenancePanel) and p.isVisible()], \
            "an Inspect panel for the previous recording is still on screen"
        b = _session(n_laps=5)
        win.view = CentralView(b, ["/tmp/pacer-prov-b.MP4"], sidecar_path=None, parent=win)
        win.setCentralWidget(win.view)             # deletes A's view, as the real swap does
        left = _live_panels()
        assert left == [], (f"{len(left)} panel(s) of the previous recording survived it "
                            f"(hidden or leaking), one stating {stated}")

        # A panel on B works, and a committed timing-line edit closes it.
        laps = win.view.table
        lap_id = laps._lap_id(0)
        _inspect_cell(laps.table, 0, _TIME_COL, laps._on_context_menu)
        (panel,) = _live_panels()
        assert panel.isVisible() and panel.prov.formatted == laps.table.item(0, _TIME_COL).text() \
            .replace(" ★", "")
        before = b.lap_time(lap_id)
        win.view._on_lines(_shifted(b.start_line, 3.0), b.sector_lines)
        assert b.lap_time(lap_id) != before, "the edit did not re-time the inspected lap"
        left = _live_panels()
        assert left == [], (f"a start-line move re-timed lap {lap_id} ({before:.3f} -> "
                            f"{b.lap_time(lap_id):.3f} s) and {len(left)} panel(s) still state "
                            f"{panel.prov.formatted if left else ''}")
    finally:
        _restore_menus(saved)
        view =getattr(win, "view", None)
        if view is not None:
            view.dispose()
        win.close()
        win.deleteLater()
        _live_panels()
    print("test_an_inspect_panel_closes_with_its_recording_and_its_timing_lines OK — 3 panels "
          "gone with A's view, B's panel gone on a start-line move")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} PROVENANCE-PANEL TESTS PASSED")
