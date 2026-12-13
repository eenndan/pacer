"""One real StudioWindow per test FILE, put back between its tests: `SharedWindow`.

WHY. A window test opened a fresh `StudioWindow` on the demo for every test: ~0.9 s of build and
first layout each on the dev Mac (2026-12-13, profiled: `_build_ui` 0.63 s, the load worker
0.28 s), against ~0.3 s of test body: tests/test_quickest_passes.py opened 56. The owner ruled the suite must take 2-3 minutes (2026-12-12),
so a file's tests that only READ the window, or change what a user can change back (the lap
picked, the tab, the playhead, a played pass, a compare, a maximized panel), share one window,
and a test about opening, closing, a first launch or persistent state keeps a fresh one.

HOW A TEST GETS A WINDOW THAT IS AS GOOD AS A FRESH ONE. `acquire()` builds the window once, with
the file's own `open_fn`, and records its PRISTINE state; every later `acquire()` hands it back
after `release()` has put it back:
  1. UNDO THE TEST'S PATCHES. A test replaces a method on an instance (`view.video.play_clip =
     record`, `view.plots.frame_span = lambda …`). Every instance attribute holding a plain
     function or partial that shadows a class attribute, and that the pristine window did not
     have, is deleted again, on the window, its view, the session and every studio / pyqtgraph
     object reachable from them in three steps. A patch on the SESSION (or anything under it)
     means the derived views were built from a patched session: the window is discarded.
  2. BACK OUT THROUGH THE APP'S OWN PATHS, as a user would: Esc until nothing fills the frame (a
     race, video focus, a maximized panel, a corner compare, a played pass, fullscreen), the
     compare button if a compare is on, the pristine lap pick and playhead (`restore_place`, what
     a reload's Cancel uses), the pristine tab, the status line cleared, then the file's own
     `reset(win)` for what only it changes.
  3. CHECK IT. `fingerprint(win)` — the lap pick, playhead, followed lap, tab, compare, race,
     debrief, maximized panel, pinned corner, played pass, chart and map ranges, window size,
     the session's laps and lines, plus the file's `extra(win)` — must equal the pristine one.
     Anything that differs DISCARDS the window (closed and drained), and the next `acquire()`
     builds a fresh one. A test that changes what the check cannot see (a signal disconnected and
     reconnected, a module function swapped and put back) calls `taint()` first. So a reset that missed something costs a rebuild, never a wrong pass:
     `PACER_SHARED_WINDOW_LOG=1` prints each discard and why, which is how a file's reset is
     tuned. A test that changes what the check cannot see (a signal disconnected and reconnected,
     a module function swapped and put back) calls `taint()`, and its window is closed.
A test calls the file's `_close(win)` as before; the file routes the shared window to `release`.

ORDER. Each file's CTest entry runs its tests in its runner's order (most sort by name); each must
pass reversed too (`pytest -p no:randomly` over the reversed collection), which is what catches a
test leaning on what the one before left.

WHEN IT DOES NOT PAY. Recording and checking cost ~0.05-0.2 s a release; a file whose tests mostly
patch the session or move its lines rebuilds on nearly every release and gets slower:
tests/test_quickest_sectors.py measured 51.6 -> 60-63 s with it (before #859), so it keeps fresh windows.
"""
from __future__ import annotations

import functools
import os
import sys
import time
import types

from PySide6.QtCore import SIGNAL, QMetaMethod, QObject
from PySide6.QtWidgets import QApplication

_PATCH_TYPES = (types.FunctionType, types.BuiltinFunctionType, functools.partial, types.MethodType)
_WALK_DEPTH = 3
_WALK_CAP = 4000


def _log(msg: str) -> None:
    if os.environ.get("PACER_SHARED_WINDOW_LOG"):
        print(f"[shared window] {msg}", file=sys.stderr)


def _ours(obj) -> bool:
    mod = type(obj).__module__ or ""
    return mod.startswith(("studio", "pyqtgraph", "PySide6"))


def _reachable(roots) -> list:
    """The studio / pyqtgraph / Qt objects reachable from `roots` through instance dicts, at most
    `_WALK_DEPTH` steps and `_WALK_CAP` objects: where a test's instance patch can sit."""
    seen: dict[int, object] = {}
    frontier = [r for r in roots if r is not None]
    for _ in range(_WALK_DEPTH + 1):
        nxt = []
        for obj in frontier:
            if id(obj) in seen or len(seen) >= _WALK_CAP:
                continue
            seen[id(obj)] = obj
            d = getattr(obj, "__dict__", None)
            if not isinstance(d, dict):
                continue
            for v in list(d.values()):
                if isinstance(v, (list, tuple)):
                    nxt += [x for x in v[:64] if _ours(x)]
                elif _ours(v) and not isinstance(v, type):
                    nxt.append(v)
        frontier = nxt
    return list(seen.values())


def _connections(objs) -> dict:
    """{(object, signal): receiver count} over the studio QObjects in `objs`, for the signals their
    own classes declare: a test that connects a recorder or disconnects the window's own slot
    leaves a count that differs, and the window is discarded."""
    out = {}
    for obj in objs:
        if not isinstance(obj, QObject) or not (type(obj).__module__ or "").startswith("studio"):
            continue
        meta = obj.metaObject()
        for i in range(QObject.staticMetaObject.methodCount(), meta.methodCount()):
            m = meta.method(i)
            if m.methodType() == QMetaMethod.MethodType.Signal:
                sig = bytes(m.methodSignature().data()).decode()
                try:
                    out[(id(obj), sig)] = obj.receivers(SIGNAL(sig))
                except (RuntimeError, TypeError):
                    continue
    return out


def _patches(obj) -> dict:
    """Instance attributes of `obj` that hold a function shadowing an attribute of its class."""
    d = getattr(obj, "__dict__", None)
    if not isinstance(d, dict):
        return {}
    cls = type(obj)
    return {k: v for k, v in d.items() if isinstance(v, _PATCH_TYPES) and hasattr(cls, k)}


def _rng(view_box) -> tuple:
    (x0, x1), (y0, y1) = view_box.viewRange()
    return tuple(round(v, 6) for v in (x0, x1, y0, y1))


def _table_text(table, tips: bool = False) -> tuple:
    """Every cell's text (and tooltip) of a QTableWidget: a view derived from a session a test
    patched and put back reads differently here, and the window is discarded."""
    out = []
    for r in range(table.rowCount()):
        for c in range(table.columnCount()):
            it = table.item(r, c)
            if it is not None:
                out.append((r, c, it.text(), it.toolTip() if tips else ""))
    return tuple(out)


def _focus_name() -> str:
    w = QApplication.focusWidget()
    return "" if w is None else f"{type(w).__name__}:{w.objectName()}"


def fingerprint(win) -> dict:
    """What a test can read off a window that a fresh one fixes: see the module docstring."""
    view, s = win.view, win.session
    fp = {
        "size": (win.width(), win.height()),
        "fullscreen": win.isFullScreen(),
        "laps": tuple(view.table.selected_lap_ids()),
        "playhead": view._playback.latest_t,
        "followed": view._playback.followed_lap,
        "tab": view.tab_bar.currentIndex(),
        "comparing": view._comparing(),
        "racing": view.is_racing(),
        "debrief": view.is_debrief(),
        "maximized": view._maximized_panel is not None,
        "video_focus": view.is_video_focused(),
        "pinned": view.map.pinned_corner(),
        "pass": repr(view.pass_subject()),
        "zoomed": view.pass_zoomed(),
        "charts": _rng(view.plots.p_speed.getViewBox()),
        "chart_fit": (view.plots._fit_x_range, view.plots._fit_y_range),
        "delta": _rng(view.plots.p_delta.getViewBox()),
        "axis": view.plots.axis_mode(),
        "map": _rng(view.map.plot.getViewBox()),
        "lap_count": s.lap_count(),
        "valid": tuple(s.valid_lap_ids()),
        "excluded": tuple(s.excluded_lap_ids()),
        "lines": repr(s.timing_lines_latlon()),
        "lap_table": _table_text(view.table.table),
        "status": win.statusBar().currentMessage(),
        "active": QApplication.activeWindow() is win,
        "focus": _focus_name(),
        "popup": QApplication.activePopupWidget() is not None,
        "modal": QApplication.activeModalWidget() is not None,
    }
    return fp


class _Entry:
    """One shared window and what it was when built (its PRISTINE state)."""

    def __init__(self, key, win):
        self.key, self.win = key, win
        self.session = win.session
        view = win.view
        self.place = view.place()
        self.tab = view.tab_bar.currentIndex()
        self.focus = QApplication.focusWidget()
        plots = view.plots
        self.charts = tuple(tuple(tuple(r) for r in p.getViewBox().viewRange())
                            for p in (plots.p_speed, plots.p_delta))
        self.fit = (plots._fit_x_range, plots._fit_y_range)
        self.reach = _reachable(_roots(win))    # held, so no id below is reused by a new object
        self.keys = {id(o): set(getattr(o, "__dict__", {}) or {}) for o in self.reach}
        self.links = _connections(self.reach)
        self.fp: dict = {}
        self.tainted = False

    def forget(self) -> None:
        # Every wrapper the record holds goes first: the next build should not pay for them.
        self.reach, self.focus, self.session, self.keys, self.links = [], None, None, {}, {}


def _roots(win):
    view = win.view
    return [win, view, getattr(view, "video", None), getattr(win, "session", None)]


class SharedWindow:
    """See the module docstring. `open_fn(*key)` builds a window as the file's tests expect it;
    `close_fn(win)` really closes one; `prepare(win)` hands a reused window what a fresh build
    reads (a pref a test set first); `reset(win, pristine)` / `extra(win)` are the file's own share
    of the put-back and the check; `settle(seconds)` is the file's settle. Windows are kept per
    `key` (a line count, a size), at most `pool` of them, the least recently used closed first."""

    def __init__(self, open_fn, close_fn, settle, *, reset=None, extra=None, prepare=None,
                 pool: int = 1):
        self._open, self._really_close, self._settle = open_fn, close_fn, settle
        self._reset, self._extra, self._prepare = reset, extra, prepare
        self._pool = pool
        self._entries: dict[tuple, _Entry] = {}     # least recently used first
        self._last: _Entry | None = None
        self.builds = 0

    # ------------------------------------------------------------------ the calls a file makes
    def acquire(self, *key):
        """The shared window for `key`, put back to its pristine state (built on first use)."""
        e = self._entries.pop(key, None)
        if e is None:
            while len(self._entries) >= self._pool:
                self._close(next(iter(self._entries.values())), "the pool is full")
            win = self._open(*key)
            self.builds += 1
            e = _Entry(key, win)
            e.fp = self._fp(win)
            _log(f"built {key} ({len(QApplication.allWidgets())} widgets alive)")
        else:
            # Another window a test opened and closed since may have taken the activation a
            # fresh window's show() gives it (key events go to the active window).
            if QApplication.activeWindow() is not e.win:
                e.win.activateWindow()
                self._settle(0.02)
            if self._prepare is not None:
                self._prepare(e.win)
        self._entries[key] = e                      # most recently used last
        self._last = e
        return e.win

    def release(self, win) -> None:
        """Put a shared window back for the next test, or close it; close any other window."""
        e = self._entry(win)
        if e is None:
            self._really_close(win)
            return
        t0 = time.perf_counter()
        why = "the test tainted it" if e.tainted else self._put_back(e)
        e.tainted = False
        _log(f"put back in {time.perf_counter() - t0:.3f} s" + (f": CLOSED, {why}" if why else ""))
        if why:
            self._close(e, why)

    def discard(self) -> None:
        """Close every shared window (a test about to change what they were built from)."""
        for e in list(self._entries.values()):
            self._close(e, "asked")

    def taint(self) -> None:
        """The last acquired window changed in a way the check cannot see (a signal rewired to
        another slot, a module function swapped and put back): close it when it is released."""
        if self._last is not None:
            self._last.tainted = True

    @property
    def pristine(self) -> dict:
        """The last acquired window's pristine fingerprint (the file's `extra` under "extra")."""
        return self._last.fp if self._last is not None else {}

    def owns(self, win) -> bool:
        return self._entry(win) is not None

    # ------------------------------------------------------------------ inside
    def _entry(self, win):
        return next((e for e in self._entries.values() if e.win is win), None) if win else None

    def _close(self, e: _Entry, why: str) -> None:
        self._entries.pop(e.key, None)
        if self._last is e:
            self._last = None
        _log(f"closed {e.key}: {why}")
        e.forget()
        self._really_close(e.win)

    def _fp(self, win) -> dict:
        fp = fingerprint(win)
        if self._extra is not None:
            fp["extra"] = self._extra(win)
        return fp

    @staticmethod
    def _put_charts_back(e: _Entry) -> None:
        """The charts' fitted range as the first open drew it. A lap pick refits them with
        pyqtgraph's autoRange, whose padding depends on the plot's width at that moment, and the
        first open fits before the grid's final layout: re-picking the same lap gives a range a
        few metres narrower (-18.9…995.3 against -41.7…1002.8 on the demo). The check below holds
        both ranges and the fit the loss tour restores to the pristine values."""
        plots = e.win.view.plots
        (sx, sy), (dx, dy) = e.charts
        # The Δ chart's x is linked to the speed chart's (`setXLink`), lined up through the two
        # plots' screen geometry, and pyqtgraph pushes a range set on EITHER across the link. The
        # first open fitted the Δ chart before the grid's final layout, so its x sits a few metres
        # off what the link gives (-57.6 against -47.8 on the demo): a state no setRange through
        # the link reaches, and a put-back that tried closed the window after every pass compare
        # (5 of the 17 rebuilds in test_quickest_passes, 3 of 13 in
        # test_quickest_strips_and_compares, 2026-12-13). So the speed chart goes first, through
        # the link, and the Δ chart last with the speed chart's link blocked: each is the first
        # open's range again, which is what the check below holds.
        speed_vb = plots.p_speed.getViewBox()
        for item, (x, y) in ((plots.p_speed, (sx, sy)), (plots.p_delta, (dx, dy))):
            vb = item.getViewBox()
            if [list(r) for r in vb.viewRange()] != [list(x), list(y)]:
                speed_vb.blockLink(vb is not speed_vb)
                try:
                    vb.setRange(xRange=x, yRange=y, padding=0)
                finally:
                    speed_vb.blockLink(False)
        plots._fit_x_range, plots._fit_y_range = e.fit

    @staticmethod
    def _undo_patches(e: _Entry) -> str | None:
        win = e.win
        session_ids = {id(o) for o in _reachable([win.session])}
        hit_session = []
        for obj in _reachable(_roots(win)):
            keep = e.keys.get(id(obj))
            for k in _patches(obj):
                if keep is not None and k in keep:
                    continue
                try:
                    delattr(obj, k)
                except AttributeError:
                    continue
                if id(obj) in session_ids:
                    hit_session.append(f"{type(obj).__name__}.{k}")
        return f"the session was patched ({', '.join(hit_session)})" if hit_session else None

    def _put_back(self, e: _Entry) -> str | None:
        win, pristine = e.win, e.fp
        try:
            why = self._undo_patches(e)
            if why:
                return why
            if win.session is not e.session:
                return "the window holds another session"
            links = _connections(_reachable(_roots(win)))
            moved = sorted({k[1] for k, n in e.links.items() if links.get(k) != n})
            if moved:
                return f"a signal's connections changed ({', '.join(moved[:4])})"
            for w in (QApplication.activePopupWidget(), QApplication.activeModalWidget()):
                if w is not None:
                    w.close()
            view = win.view
            for _ in range(8):
                if not win._escape_out():
                    break
            if view._comparing():
                view.video.compare_btn.click()
            if view.is_racing():
                view.end_lap_race()
            self._settle(0.05)
            if view.place() != e.place:
                # Only when the test moved it: a re-pick of the same lap refits the charts to the
                # lap pick's range, not the first open's (`_put_charts_back`).
                view.restore_place(e.place)
            view.select_lap_tab(e.tab)
            if pristine["pinned"] is None and view.map.pinned_corner() is not None:
                view._drop_owned_ring()
                view.map.highlight_corner(None)
            if (win.width(), win.height()) != pristine["size"]:
                win.resize(*pristine["size"])
                self._settle(0.3)
            self._put_charts_back(e)
            if pristine["active"] and QApplication.activeWindow() is not win:
                win.activateWindow()
                self._settle(0.02)
            if e.focus is not None:
                e.focus.setFocus()
            elif QApplication.focusWidget() is not None:
                QApplication.focusWidget().clearFocus()
            if self._reset is not None:
                self._reset(win, pristine)
            win.statusBar().clearMessage()
            self._settle(0.05)
            now = self._fp(win)
        except Exception as exc:  # noqa: BLE001 — a window that cannot be put back is closed
            return f"the put-back raised {exc!r}"
        diff = {k: (pristine.get(k), v) for k, v in now.items() if pristine.get(k) != v}
        return f"differs from pristine: {diff}" if diff else None


# ------------------------------------------------------------------ the Corners page's share
# For the files whose tests drive Corners ▸ Quickest passes (test_quickest_passes,
# test_quickest_sectors): pass `prepare=corners_prepare, reset=corners_reset,
# extra=corners_extra`.
def set_corners_view(win, want: str) -> None:
    """The Corners view `want`, by CornersPage.__init__'s own steps (no focus move, no signal): a
    fresh window reads `prefs.corners_view()` there."""
    view = win.view
    page = view.corners_page
    if page._view != want:
        page._view = want
        (page.quickest_btn if want == "quickest" else page.lap_btn).setChecked(True)
        if want == "quickest":
            page.quickest.refresh()
        page._apply()
        view._update_table_header()


def corners_prepare(win) -> None:
    """What a fresh window reads at build: the Corners view a test set with
    `prefs.set_corners_view` before asking for the window."""
    from studio import prefs
    set_corners_view(win, prefs.corners_view())


def corners_reset(win, pristine) -> None:
    view = win.view
    view._forget_quickest_cycle()
    want, _playing, _clip, row, _text = pristine["extra"]
    set_corners_view(win, want)
    q = view.corners_page.quickest
    if want == "quickest":
        q.refresh()
    q.table.setCurrentCell(row, 0)


def corners_extra(win) -> tuple:
    view = win.view
    page = view.corners_page
    q = page.quickest
    return (page._view, q.playing(), view.video.pane.pass_clip(), q.table.currentRow(),
            _table_text(q.table, tips=True) if page._view == "quickest" else ())
