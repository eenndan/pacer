"""Each compare pane says its own speed, on the published demo (cool/each-pane-says-its-speed).

WHY. A compare is usually opened from a Coaching row, and the row's reason is usually a SPEED:
on the demo, C1's says "carry more apex speed (−7.6 km/h)". Until this change the only number on
the video was Δ time (the seam, two badges); lap B's speed was on no surface but a chart curve and
the footer read lap A's alone. Each pane's strip now prints its pane's speed beside its Δ, from
`Session.speed_at_time` — the accessor the hero readout prints through, so pane A's number is the
hero's — formatted by the hero's own `theme.format_speed_run`, in the window's unit.

WHAT THE ROW'S FIGURE IS, AND WHAT A DRIVER CAN CHECK WITH HIS EYES. The row's apex figure is a
median, over the counted laps, of each lap's apex speed (the LOWEST speed inside the corner)
against the best lap's. On the demo the row's pair is lap 4 (the typical pass) and lap 13 (the
best). The two laps do not reach their lowest speed at the same place: lap 4 at 135 m into the
lap, lap 13 at 124 m. So with pane B distance-locked to pane A's position, the two strips at lap 4's
apex differ by MORE than the row's figure — 48 against 57 km/h, −8.6 against −7.6 (lap 13 is
already accelerating there) — and pinning "the same-point difference equals the row's figure",
as the task was first framed, would pin something false. What does hold, and what this test pins:
step through C1 with the panes locked and each strip's LOWEST reading is that lap's apex speed, so
the two lows differ by the row's figure within 0.5 km/h (they differ by 7.74 against 7.63 here).

ONE SPEED AT THE PLAYHEAD (cool/one-speed-at-the-playhead), checked first in the same window: the
chart readout strip and the datum line's B (the playhead) print the hero's speed at a tenth, not
the plotted ~400-point curve's. Before, the strip said "speed 68.7 km/h" under a hero "67 km/h".

AND THE WINDOW SAYS mph IN mph (cool/mph-means-mph-everywhere). With the compare up (so the gain
shading is on the speed chart), View ▸ Units' own slot flips the window to mph: the visible text
and every hover, status tip and accessible text of every widget, action, table cell and chart item
is walked for a km/h token (an explicit allow-list for what names km/h on purpose), and back in
km/h every string must be what it was.

No media: the panes are the inert triplet and their positions are set where the tick reads them,
which is what a landed seek leaves there.

Run: QT_QPA_PLATFORM=offscreen python tests/test_compare_pane_speed.py
"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("PACER_NO_MEDIA", "1")

from test_debrief_landing import _APP, _fresh_app_support, _open, _settle  # noqa: E402

from studio import coaching as K  # noqa: E402
from studio import sidecar, theme  # noqa: E402

# ---------------------------------------------- mph means mph everywhere (cool/mph-means-mph-…)
# The figures and labels followed View ▸ Units; three hovers did not: the readout strip's slope
# note ("±0.62 km/h"), the gain shading's gate ("±1.75 km/h") and the Stats STRAIGHTS table and
# cells ("a speed several km/h out"). The check is the sweep's own walk, so a NEW km/h string
# fails it too: the visible text (labels, buttons, tab and menu items, cells, headers, axis titles,
# chart text) and every tooltip, status tip, what's-this and accessible text of every widget and
# action of the window, every item-view cell and header, and every chart item.
# Rides this file's window because it is the one with a compare up, so the gain shading — drawn
# only for a pair of laps — is on the chart (a second window would cost ~0.9 s).
_KMH_TOKEN = ("km/h", "kmh", "kph", "km / h")
# Left in km/h in an mph window ON PURPOSE, each with why. Matched by text: each is a whole
# sentence no other surface says. (The Units menu's own "km/h" item, a bare token, is exempt by
# SITE instead: `_speech` skips that one action, so a bare "km/h" anywhere else still fails.)
_KMH_ON_PURPOSE = (
    "Speed display unit (km/h ↔ mph)",              # View ▸ Units: the menu names both choices
    "Always written in metric units (km/h, m, s)",  # File ▸ Export CSV: a fixed schema, said so
)


def _speech(win) -> dict:
    """{(site, what): text} for every string the window shows or says on hover / to a reader."""
    import pyqtgraph as pg
    from PySide6.QtCore import QModelIndex, Qt
    from PySide6.QtGui import QAction
    from PySide6.QtWidgets import (
        QAbstractButton,
        QAbstractItemView,
        QGraphicsView,
        QLabel,
        QLineEdit,
        QTabBar,
        QWidget,
    )

    from studio import units
    out = {}
    roles = (Qt.DisplayRole, Qt.ToolTipRole, Qt.StatusTipRole, Qt.WhatsThisRole,
             Qt.AccessibleTextRole, Qt.AccessibleDescriptionRole)
    # Keyed by each object's place in its walk, never by `id()`: the widget walk's wrappers are
    # freed before the action walk, and a wrapper PySide makes for a C++-built object can land on
    # a freed address — an action's `(id, "text")` then overwrote a widget's, and that widget's
    # string went unscanned (the flaw tests/test_a_window_is_styled_once.py fixed for its census).
    for n, w in enumerate([win, *win.findChildren(QWidget)]):
        site = ("widget", n)
        for attr in ("toolTip", "statusTip", "whatsThis", "accessibleName",
                     "accessibleDescription", "windowTitle"):
            out[(site, attr)] = getattr(QWidget, attr)(w)
        if isinstance(w, (QLabel, QAbstractButton)):
            out[(site, "text")] = w.text()
        elif isinstance(w, QLineEdit):
            out[(site, "text")] = w.text()
            out[(site, "placeholder")] = w.placeholderText()
        elif isinstance(w, QTabBar):
            for i in range(w.count()):
                out[(site, "tab", i)] = w.tabText(i)
                out[(site, "tabTip", i)] = w.tabToolTip(i)
        if isinstance(w, QAbstractItemView) and w.model() is not None:
            m = w.model()
            try:
                cols = m.columnCount(QModelIndex())
            except TypeError:       # a list model: columnCount is private, and it is 1
                cols = 1
            for r in range(m.rowCount(QModelIndex())):
                for c in range(cols):
                    for role in roles:
                        out[(site, r, c, role)] = m.data(m.index(r, c), role)
            for c in range(cols):
                for role in (Qt.DisplayRole, Qt.ToolTipRole):
                    out[(site, "header", c, role)] = m.headerData(c, Qt.Horizontal, role)
        if isinstance(w, QGraphicsView) and w.scene() is not None:
            for k, it in enumerate(w.scene().items()):
                out[(site, "item", k)] = it.toolTip()
                if hasattr(it, "toPlainText"):          # chart text: labels, legends, markers
                    out[(site, "itemText", k)] = it.toPlainText()
                if isinstance(it, pg.AxisItem):         # the axis titles ("speed (km/h)")
                    out[(site, "axis", k)] = it.labelText
    kmh_choice = win._unit_actions[units.KMH]           # the one site a bare "km/h" may sit
    for n, a in enumerate(win.findChildren(QAction)):
        if a is kmh_choice:
            continue
        site = ("action", n)
        out[(site, "text")] = a.text()
        out[(site, "toolTip")] = a.toolTip()
        out[(site, "statusTip")] = a.statusTip()
        out[(site, "whatsThis")] = a.whatsThis()
        # A gated menu item keeps its own hover here while its tooltip says why it is off
        # (StudioWindow._gate_action), and the gate re-syncs only when its menu opens.
        out[(site, "featureTip")] = a.property("featureTip")
    return {k: v for k, v in out.items() if isinstance(v, str) and v}


def _says_kmh(text: str) -> bool:
    for kept in _KMH_ON_PURPOSE:
        text = text.replace(kept, "")
    return any(t in text.lower() for t in _KMH_TOKEN)


def _drained() -> None:
    """Settle, then run the deferred deletes: a flip replaces the Coaching rows, and the old ones
    are still the window's children (saying the same words twice) until their deleteLater runs."""
    from PySide6.QtCore import QCoreApplication, QEvent
    _settle(0.05)
    QCoreApplication.sendPostedEvents(None, QEvent.DeferredDelete)


def _the_window_says_mph_in_mph_and_comes_back(win) -> str:
    """Flip the window to mph through View ▸ Units' own slot, walk `_speech`, flip back: no km/h
    left in mph, the three fixed hovers carry the mph FIGURE, and km/h restores every string."""
    from studio import units
    v = win.view
    tab = v.tab_bar.currentIndex()
    win.show_stats_tab()          # the Stats page renders its unit only when shown
    _drained()
    before = _speech(win)
    win._on_unit_selected(units.MPH)
    _drained()
    mph = _speech(win)
    bad = sorted({t for t in mph.values() if _says_kmh(t)})
    assert not bad, "km/h in an mph window:\n" + "\n---\n".join(bad)
    said = "\n".join(mph.values())
    for figure in ("speed noise is ±0.39 mph",     # 0.62 km/h, the readout strip's slope note
                   "two traces (±1.09 mph)",        # 1.75 km/h, the gain shading's gate
                   "a speed a few mph out"):        # the STRAIGHTS table: words, not a figure
        assert figure in said, f"{figure!r} is on no surface"
    for kept in _KMH_ON_PURPOSE:                    # a stale allow-list entry hides nothing
        assert kept in said, f"{kept!r} is allowed but on no surface"
    win._on_unit_selected(units.KMH)
    _drained()
    after = _speech(win)
    v.tab_bar.setCurrentIndex(tab)
    _settle(0.05)
    # As a multiset of texts, not per widget: a unit flip rebuilds the Coaching rows (new widgets,
    # the same words), and what must come back is what the window SAYS.
    from collections import Counter
    gone, new = Counter(before.values()) - Counter(after.values()), \
        Counter(after.values()) - Counter(before.values())
    assert not gone and not new, (list(gone)[:3], list(new)[:3])
    return f"{len(mph)} strings in mph, none km/h; km/h restored all {len(before)}"


def _speed(text: str) -> float:
    """The number a strip prints ("48 km/h" -> 48.0)."""
    return float(text.split()[0])


# Where on the demo's best lap (in 24ths of its window) the chart readout strip printed another
# speed than the hero before cool/one-speed-at-the-playhead, of 24 evenly spaced positions: by
# seek, km/h at 2.5, 14.5 and 15.5 (the worst: hero "67 km/h", strip "speed 68.7 km/h") and mph at
# 9.5, 14.5 and 18.5; by chart scrub, km/h at 16.5 (73 against 72.2). Each is a place where the
# plotted ~400-point curve, between two of its points, is not the 10 Hz sample the hero prints.
_SEEK_AT = tuple(k / 24 for k in (2.5, 9.5, 14.5, 15.5, 18.5))
_SCRUB_AT = 16.5 / 24


def _strip_speed(plots) -> str:
    """The number the readout strip prints for the speed ("speed 68.7 km/h ..." -> "68.7")."""
    text = plots.window_label.text()
    return text.split("speed ", 1)[1].split()[0]


def _hero_speed(hero) -> str:
    """The whole number the hero prints ("Δideal +0.11 s     67 km/h" -> "67")."""
    return hero.text().split()[-2]


def _one_speed_at_the_playhead(win) -> None:
    """The hero and the chart readout strip (and the datum line's B, which IS the playhead) print
    one speed at two precisions: the strip's tenth, rounded the way the app rounds (`:.0f`, the
    hero's `theme.format_speed_run`), is the hero's whole number — in km/h and in mph, by seek and
    by chart scrub, at every demo position where main disagreed."""
    from PySide6.QtWidgets import QLabel

    from studio import units
    v, s = win.view, win.session
    hero, plots = v.findChild(QLabel, "DiffBox"), v.plots
    best = s.best_lap_id()
    w0, w1 = s.lap_window(best)
    seen = []

    def tenth(unit: str = units.KMH) -> str:
        """The hero's source at the playhead, to the strip's one decimal."""
        return f"{units.convert_speed(s.speed_at_time(v._playback.applied_t), unit):.1f}"

    for unit in (units.KMH, units.MPH):
        win._on_unit_selected(unit)
        for f in _SEEK_AT:
            v._playback.latest_t = w0 + f * (w1 - w0)     # where a landed seek leaves it
            v.tick()
            got = (_hero_speed(hero), _strip_speed(plots))
            seen.append(got)
            assert f"{float(got[1]):.0f}" == got[0] and got[1] == tenth(unit), (
                f"{unit} at {f:.4f} of the best lap: the hero prints {got[0]}, the chart readout "
                f"strip {got[1]}, the hero's source to a tenth {tenth(unit)} — two speeds for one "
                f"playhead ({plots.window_label.text()!r})")
    win._on_unit_selected(units.KMH)
    sx = plots._speed_curves[best][0]
    plots._scrub_to(float(sx[0] + _SCRUB_AT * (sx[-1] - sx[0])))   # one whole drag gesture
    got = (_hero_speed(hero), _strip_speed(plots))
    assert f"{float(got[1]):.0f}" == got[0] and got[1] == tenth(), ("chart scrub", got, tenth())
    # The datum line. Dropped at 21.5/48, where the curve reads 78.0 and the hero 80 (picked by
    # measurement: 3 of 48 drop places differ so). The line names its ends by POSITION, so with the
    # playhead right of the datum A is the drop and B the playhead; left of it (the `N` loss tour's
    # own layout) A is the playhead and B the drop. Either way each end is the hero's figure there.
    # Each end is checked twice: its whole number against the hero's text, its tenth against the
    # hero's source (a tenth rounded to a whole number would still round to the hero's).
    def park(f: float) -> tuple[str, str]:
        v._playback.latest_t = w0 + f * (w1 - w0)
        v.tick()
        return _hero_speed(hero), tenth()

    def ends() -> tuple[tuple[str, str], tuple[str, str]]:
        line = plots.datum_label.text().split("\n")[1]       # "speed   A 80.0 → B 74.6 km/h ..."
        a, b = line.split("A ", 1)[1].split()[0], line.split("B ", 1)[1].split()[0]
        return (f"{float(a):.0f}", a), (f"{float(b):.0f}", b)

    at_drop = park(21.5 / 48)
    plots.toggle_datum()
    for f, layout in ((0.6, "playhead right of the datum"), (0.3, "playhead left of the datum")):
        now = park(f)
        want = (at_drop, now) if f > 21.5 / 48 else (now, at_drop)
        assert ends() == want, (
            f"{layout}: the datum line prints {ends()}, the hero (whole, source tenth) was "
            f"{at_drop} at the drop and {now} now ({plots.datum_label.text()!r})")
    plots.clear_datum()
    print(f"  one speed at the playhead: {len(seen)} seeks, a scrub and the datum line both ways "
          f"agree with the hero ({seen[2]} where main was worst)")


# Δ positions picked by measurement on the demo, where the plotted Δ curve and the session's Δ
# part by more than the strip's third decimal: the best lap alone (the Δ-to-IDEAL chart) at 62.5/96
# (session +0.1947, curve +0.1926), and lap 6 against the best (the Δ-to-BEST chart) at 27.5/48
# (session +1.4965, curve +1.5057: 9 ms, the most of 288 positions over laps 1-6).
_DELTA_AT = ((None, 62.5 / 96, "ideal"), (5, 27.5 / 48, "best"))


def _num(text: str, after: str) -> float:
    """The first signed decimal in `text` after `after` (U+2212 read as a minus)."""
    import re
    m = re.search(re.escape(after) + r"\S*\s*([+\-−]?\d+\.\d+)", text)
    assert m, (after, text)
    return float(m.group(1).replace("−", "-"))


def _one_delta_at_the_playhead(win) -> None:
    """The strip's Δ at the playhead is the hero's: its source (`ideal_delta_shown` on the
    Δ-to-ideal chart, `lap_delta_shown` on the Δ-to-best one) to the strip's third decimal, and
    the hero's printed figure to within its own rounding — under BOTH baselines, the hero leading
    with the chart's (its Δbest lead is the ideal-readout chip unchecked)."""
    from PySide6.QtWidgets import QLabel
    v, s = win.view, win.session
    hero, plots = v.findChild(QLabel, "DiffBox"), v.plots
    best = s.best_lap_id()
    chip = v.ideal_readout_btn
    was_laps, was_checked = plots.selected_lap_ids(), chip.isChecked()
    try:
        for other, f, kind in _DELTA_AT:
            lid = best if other is None else other
            plots.set_laps([best] if other is None else [best, other])
            chip.setChecked(kind == "ideal")
            w0, w1 = s.lap_window(lid)
            v._playback.latest_t = w0 + f * (w1 - w0)
            v.tick()
            assert plots._delta_baseline_kind == kind, (kind, plots._delta_baseline_kind)
            shown = (s.ideal_delta_shown if kind == "ideal" else s.lap_delta_shown)(
                lid, v._playback.applied_t)
            strip = _num(plots.window_label.text(), f"Δ to {kind}")
            lead = _num(hero.text(), f"Δ{kind}")
            assert abs(strip - round(shown, 3)) < 1e-9 and abs(strip - lead) <= 0.005 + 1e-9, (
                f"Δ to {kind} at {f:.4f} of lap {lid + 1}: strip {strip:+.3f}, hero {lead:+.2f}, "
                f"the hero's source {shown:+.4f} ({plots.window_label.text()!r})")
    finally:
        chip.setChecked(was_checked)
        plots.set_laps(was_laps)


def test_each_pane_prints_its_own_speed_and_the_two_apexes_differ_by_the_rows_figure():
    from PySide6.QtWidgets import QPushButton

    from studio.app import StudioWindow
    from studio.dev import make_demo as md
    saved = sidecar.save
    sidecar.save = lambda *a, **k: None
    with tempfile.TemporaryDirectory(prefix="pane_speed_") as folder, _fresh_app_support():
        path = os.path.join(folder, "demo", "GX019001.MP4")
        md.make(path, render=False)
        win = StudioWindow([])
        win.resize(1280, 800)
        win.show()
        try:
            _open(win, path)
            v, s = win.view, win.session
            _one_speed_at_the_playhead(win)
            _one_delta_at_the_playhead(win)
            win.show_coaching_tab()
            _settle(0.2)
            button = [b for b in v.opportunities.findChildren(QPushButton)
                      if b.accessibleName() == "Compare at C1" and b.isVisible()][0]
            button.click()
            _settle(0.3)
            c, video = v.compare, v.video
            a, b = c.lap_a, c.lap_b
            assert c.active and (a, b) == (3, s.best_lap_id()), (a, b)   # lap 4 vs lap 13
            row = [r for r in s.coaching_opportunities().rows if r.cid == 1][0]
            assert row.reason.kind == K.REASON_APEX, row.reason
            figure = row.reason.apex_speed_gain            # +7.63: the best lap is quicker there

            ci = [k.cid for k in s.corners.corner_list()].index(1)
            apex_a = s.corners.lap_corner_stats(a)[ci]
            dist, _sp, elapsed = s._lap_arrays(a)
            import numpy as np
            t_apex = s.lap_window(a)[0] + float(np.interp(apex_a.apex_dist, dist, elapsed))
            best_d = s.best_lap_total_distance()

            def park(t_a: float) -> tuple[str, str, float]:
                """Both panes where a distance-locked step leaves them, then one tick."""
                x = s.plot_x_at_media_time(a, t_a, "distance", best_distance=best_d)
                t_b = s.media_time_at_plot_x(b, x, "distance", best_distance=best_d)
                video.pane._latest_global, video.secondary._latest_global = t_a, t_b
                c.tick()
                return video._cell_a.speed.text(), video._cell_b.speed.text(), t_b

            # At lap A's apex pane A prints the hero's number (one accessor, one formatter).
            sa, sb, t_b = park(t_apex)
            assert sa == theme.format_speed_run(apex_a.apex_speed, a), (sa, apex_a.apex_speed)
            assert sb == theme.format_speed_run(s.speed_at_time(t_b), b), sb
            same_point = s.speed_at_time(t_apex) - s.speed_at_time(t_b)
            # Step through C1, panes locked: each strip's lowest reading is its lap's apex speed.
            lows = [float("inf"), float("inf")]
            shown = [float("inf"), float("inf")]
            for k in range(-15, 15):                       # ±1.5 s around lap A's apex, 0.1 s
                t_a = t_apex + 0.1 * k
                sa, sb, t_b = park(t_a)
                lows = [min(lows[0], s.speed_at_time(t_a)), min(lows[1], s.speed_at_time(t_b))]
                shown = [min(shown[0], _speed(sa)), min(shown[1], _speed(sb))]
            apex_b = s.corners.lap_corner_stats(b)[ci].apex_speed
            assert abs(lows[0] - apex_a.apex_speed) < 1e-9, (lows, apex_a.apex_speed)
            assert abs(lows[1] - apex_b) <= 0.5, (lows, apex_b)
            assert abs((lows[1] - lows[0]) - figure) <= 0.5, (
                f"the two strips' lows through C1 differ by {lows[1] - lows[0]:.2f} km/h, the "
                f"row says {figure:.2f}")
            assert shown == [round(lows[0]), round(lows[1])], (shown, lows)
            # The window's unit, live: mph from the next tick, still moving or not.
            v.set_speed_unit("mph")
            c.tick()                    # the window's 30 Hz tick; the panes have not moved
            assert video._cell_a.speed.text() == theme.format_speed_run(
                s.speed_at_time(t_a), a, "mph"), video._cell_a.speed.text()
            assert video._cell_a.speed.text().endswith(" mph")
            v.set_speed_unit("kmh")
            import time
            t0 = time.perf_counter()
            swept = _the_window_says_mph_in_mph_and_comes_back(win)
            print(f"  mph sweep: {swept} ({time.perf_counter() - t0:.2f} s)")
            win.toggle_compare()
            _settle(0.2)
            assert not c.active and video._cell_a is None
            print(f"test_each_pane_prints_its_own_speed_and_the_two_apexes_differ_by_the_rows_"
                  f"figure OK: lows {lows[0]:.2f} / {lows[1]:.2f} km/h, Δ {lows[1] - lows[0]:.2f} "
                  f"against the row's {figure:.2f}; at lap A's apex the same-point Δ is "
                  f"{-same_point:.2f}")
        finally:
            sidecar.save = saved
            win.close()
            win.deleteLater()
            _settle(0.2)
    assert _APP is not None


if __name__ == "__main__":
    test_each_pane_prints_its_own_speed_and_the_two_apexes_differ_by_the_rows_figure()
