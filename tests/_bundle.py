"""Bundles: several small test files run in ONE process, so the start-up floor is paid once.

WHY (2026-12-13). Every tests/test_*.py was its own CTest registration and its own process. A
process pays a floor before its first test: measured alone on the dev Mac, a bare interpreter
0.01 s, numpy + the bindings + studio.session 0.27 s, a themed QApplication 0.55 s, and with
studio.app 1.0 s. Inside a loaded suite it costs far more: over 111 small files, a file's -j8 suite
time fits 0.99 x its time alone + 1.38 s (rms 0.70 s; at -j4, 1.07 x + 0.74 s), so a file that
takes 0.1 s alone took ~1 s in the suite. A bundle pays that constant once for ten files.

A bundle is one registration, `bundle.<name>`, running `python tests/_bundle.py <name>`: each of
its files in turn, through the file's OWN `__main__` runner (`runpy.run_path(path,
run_name="__main__")`), as `python tests/<file>.py` runs it. THE LIST is tests/bundles.txt, the one
place a bundle is defined, with the rule for joining one. A bundled file keeps its own
registration too, labelled `bundled`: the suite tasks (`pixi run test`, `test-fast`) run with
`-LE bundled`, so there it runs once, inside its bundle, while `ctest -R '^test_x$'` and pytest
still run it alone, unchanged. (`test-core` and `test-ciworld` select by name, and the rule for
joining keeps every name they select out of a bundle, so they run what they did.)
tests/test_bundles.py holds all of it.

WHAT A FILE GETS OF ITS OWN, as a fresh process would give it:
  * its own module globals (run_path executes the file anew) and `sys.argv == [its path]`; the
    working directory, `os.environ` and `sys.path` it started with are put back after it;
  * its own app-support jail: a fresh temp dir exported as PACER_APP_SUPPORT_DIR for its run and
    removed after it (studio/app_support.py), so one file's library or prefs never reach the next;
  * every module attribute it REBOUND is put back — `studio.prefs._app_support_dir = …`,
    `QMessageBox.question = …` left patched by a file's last test — in each module of this
    checkout and the Qt classes a member patches (`_QT_PATCHED`), and the log says which
    (`put back: …`). That is the seam-patch idiom of ~35 members, exact to restore (identity), so
    it is information, never a failure;
  * process state OUTSIDE any namespace is put back too, and each change is a LEAK, printed as
    `BUNDLE LEAK: tests/<file>.py: <what>`: the time zone (`time.tzset`), the `warnings` filters,
    the root logger's level and handlers and `logging.disable`, `sys.excepthook` and
    `threading.excepthook`, numpy's `np.seterr`, and in a window bundle Qt's message handler, the
    QApplication's font, palette and style sheet and pyqtgraph's config options (`_watched`). A leak the runner put back passes in CTest and FAILS under `--strict`,
    the by-hand proof; one it could not put back fails the file everywhere;
  * the top-level widgets it made are closed and deleted after it (`_close_windows`).
What it does NOT get is a fresh copy of what a module mutated in place (a cache dict filling), or
a QApplication of its own: a window bundle shares one, themed by tests/_qtapp.py — that IS the
floor saved. So a file joins a bundle only once the bundle passes in file order AND reversed,
both `--strict`.

REFUSED AT RUN TIME, each failing the file by name: a file that brings Qt into a `qtfree*` bundle
(read off sys.modules after it, not by grep); one that calls `os._exit` (it would end the bundle
with status 0, the files after it never run); one that makes a QCoreApplication or
QGuiApplication (every widget file after it would crash); one that evicts or replaces a module in
sys.modules (what it imported meanwhile holds a second copy of that module's classes).

A FAILURE NAMES THE FILE AND THE TEST. The file's traceback prints as it would standalone (with
`tests/<file>.py`, the line, and the `test_…` function); the runner then prints
`BUNDLE FAILED: tests/<file>.py::<test function>`, goes on to the next file, so one red file does
not hide another, repeats every failure at the end and exits 1. Anything that stops the loop
early in Python (an interrupt, a runner error) prints every file it did not reach as
`BUNDLE NOT RUN: tests/<file>.py`, never silently.

THE HANG DUMP (tests/_hang_dump.py) is armed once for the whole process against the bundle's own
TIMEOUT and names the running `test_…` function and its file, as for any registration. THE MODAL
WATCHDOG (tests/_modal_watchdog.py) is armed once: when it rejects a dialog, the file that was
running FAILS by name, and its record is cleared after that file, so the next file's dialogs are
judged afresh instead of being rejected at once as a tripped standalone process rejects them.

By hand: `python tests/_bundle.py <name> [--reverse] [--strict]`; `--list` prints the bundles;
`--files [--qtfree] [--reverse] [--strict] test_a test_b …` runs an ad-hoc list (a stem, or a
path). Peak memory (ru_maxrss) is printed at the end.
"""
from __future__ import annotations

import gc
import logging
import os
import re
import resource
import runpy
import shutil
import sys
import tempfile
import threading
import time
import traceback
import types
import warnings

_TESTS = os.path.dirname(os.path.abspath(__file__))
BUNDLES_FILE = os.path.join(_TESTS, "bundles.txt")
#: The registration name of a bundle: `bundle.<name>`.
PREFIX = "bundle."
#: The label every bundled file's OWN registration carries; the suite tasks exclude it.
BUNDLED_LABEL = "bundled"
#: A bundle whose name starts with this runs no Qt: any member that imports PySide6 fails it.
QT_FREE_PREFIX = "qtfree"
_APP_SUPPORT_ENV = "PACER_APP_SUPPORT_DIR"
_QT_MODULES = ("PySide6", "shiboken6", "pyqtgraph")


def read_bundles(path: str = BUNDLES_FILE) -> dict[str, list[str]]:
    """{bundle name: [test file stem, …]} from tests/bundles.txt: a `<name>:` line, then one
    indented `test_…` stem per line; a line starting `#` is a comment. The SAME grammar
    tests/CMakeLists.txt reads with its regexes, so the two can never disagree on what a line is:
    anything else is an error in both."""
    out: dict[str, list[str]] = {}
    current = None
    with open(path, encoding="utf-8") as f:
        for raw in f:
            line = raw.rstrip("\n")
            if line.startswith("#") or not line.strip():
                continue
            head = re.fullmatch(r"([a-z0-9_]+):", line)
            member = re.fullmatch(r" +(test_[a-z0-9_]+)", line)
            if head:
                current = head.group(1)
                if current in out:
                    raise ValueError(f"{path}: bundle {current!r} is defined twice")
                out[current] = []
            elif member and current is not None:
                out[current].append(member.group(1))
            else:
                raise ValueError(f"{path}: neither `<bundle>:` nor an indented test file under "
                                 f"one: {raw!r}")
    return out


def _qt_loaded() -> bool:
    return any(m in sys.modules for m in _QT_MODULES)


def _core_app_only() -> bool:
    """A Qt application exists and it is not a QApplication (no widget can be built on it)."""
    if "PySide6.QtCore" not in sys.modules:
        return False
    from PySide6.QtCore import QCoreApplication

    app = QCoreApplication.instance()
    if app is None:
        return False
    from PySide6.QtWidgets import QApplication

    return not isinstance(app, QApplication)


def _top_levels() -> set[int]:
    """The C++ addresses of the top-level widgets alive now (none without a QApplication)."""
    if "PySide6.QtWidgets" not in sys.modules:
        return set()
    import shiboken6
    from PySide6.QtWidgets import QApplication

    if QApplication.instance() is None:
        return set()
    return {shiboken6.getCppPointer(w)[0] for w in QApplication.topLevelWidgets() if w is not None}


def _close_windows(before: set[int]) -> tuple[int, int]:
    """Close, then delete, the top-level widgets a file made and left; (closed, deleted).

    Standalone they died with the process; in a bundle each file's windows (a StudioWindow is
    tens of MB of plots and caches) would pile up to the last file. Only what the file MADE (not
    in `before`) and only what Python created: one of Qt's own (a tooltip label, a popup) is Qt's
    to delete, and deleting it crashed the process (bus error, 2026-12-13). Only a VISIBLE one is
    closed: a half-built window that was never shown (a bare `StudioWindow.__new__`) raises from
    its own closeEvent. Deletion is `deleteLater` flushed at once, after a gc that lets the file's
    own references go first; a wrapper something still holds then raises "already deleted" if
    touched, it never reaches freed memory."""
    if "PySide6.QtWidgets" not in sys.modules:
        return 0, 0
    import shiboken6
    from PySide6.QtCore import QCoreApplication, QEvent
    from PySide6.QtWidgets import QApplication

    if QApplication.instance() is None:
        return 0, 0
    gc.collect()
    made = [w for w in QApplication.topLevelWidgets()
            if w is not None and shiboken6.getCppPointer(w)[0] not in before]
    closed = deleted = 0
    for w in made:
        if w.isVisible():
            closed += 1
            try:
                w.close()
            except Exception:  # noqa: BLE001 - its own closeEvent; hidden is enough
                pass
            if shiboken6.isValid(w) and w.isVisible():
                w.hide()      # a closeEvent that ignored the close (an "unsaved" guard)
    for w in made:
        if shiboken6.isValid(w) and shiboken6.createdByPython(w):
            w.deleteLater()
            deleted += 1
    del made
    QCoreApplication.sendPostedEvents(None, QEvent.Type.DeferredDelete)
    QApplication.processEvents()
    gc.collect()
    return closed, deleted


def _watched(qt_app: bool) -> dict[str, object]:
    """{what: its value now} of the process state OUTSIDE any module namespace that a file can
    change and the next file would inherit (the snapshot `_restore` cannot see). `qt_app`: also
    the QApplication's and pyqtgraph's, which only a window bundle has."""
    root = logging.getLogger()
    out: dict[str, object] = {
        "the time zone (time.tzset)": (time.tzname, time.timezone, time.altzone, time.daylight),
        "the warnings filters": list(warnings.filters),
        "the root logger's level": root.level,
        "the root logger's handlers": list(root.handlers),
        "logging.disable": logging.root.manager.disable,
        "sys.excepthook": sys.excepthook,
        "threading.excepthook": threading.excepthook,
    }
    np = sys.modules.get("numpy")
    if np is not None:
        out["numpy's error state (np.seterr)"] = np.geterr()
    if qt_app and "PySide6.QtWidgets" in sys.modules:
        from PySide6.QtCore import qInstallMessageHandler
        from PySide6.QtGui import QFont, QPalette
        from PySide6.QtWidgets import QApplication

        handler = qInstallMessageHandler(None)   # the only way to read it: swap, and swap back
        qInstallMessageHandler(handler)
        out["Qt's message handler (qInstallMessageHandler)"] = handler
        app = QApplication.instance()
        if isinstance(app, QApplication):
            out["the QApplication's font"] = QFont(app.font())
            out["the QApplication's palette"] = QPalette(app.palette())
            out["the QApplication's style sheet"] = app.styleSheet()
    pg = sys.modules.get("pyqtgraph")
    if qt_app and pg is not None:
        out["pyqtgraph's config options"] = dict(pg.CONFIG_OPTIONS)
    return out


def _put_back_watched(before: dict[str, object], qt_app: bool) -> tuple[list[str], list[str]]:
    """Put back each `_watched` value a file changed; (changed, could not be put back)."""
    now = _watched(qt_app)
    changed = [k for k, v in before.items() if k in now and now[k] != v]
    for what in changed:
        old = before[what]
        if what.startswith("the time zone"):
            time.tzset()       # os.environ is already back: re-read TZ from it
        elif what == "the warnings filters":
            warnings.filters[:] = old  # type: ignore[index]
            getattr(warnings, "_filters_mutated", lambda: None)()
        elif what == "the root logger's level":
            logging.getLogger().setLevel(old)  # type: ignore[arg-type]
        elif what == "the root logger's handlers":
            root = logging.getLogger()
            for h in list(root.handlers):
                if h not in old:  # type: ignore[operator]
                    root.removeHandler(h)
                    h.close()  # a file handler into the jail just removed
            for h in old:  # type: ignore[attr-defined]
                if h not in root.handlers:
                    root.addHandler(h)
        elif what == "logging.disable":
            logging.disable(old)  # type: ignore[arg-type]
        elif what == "sys.excepthook":
            sys.excepthook = old  # type: ignore[assignment]
        elif what == "threading.excepthook":
            threading.excepthook = old  # type: ignore[assignment]
        elif what.startswith("Qt's message handler"):
            from PySide6.QtCore import qInstallMessageHandler

            qInstallMessageHandler(old)  # type: ignore[arg-type]
        elif what.startswith("numpy"):
            sys.modules["numpy"].seterr(**old)  # type: ignore[arg-type]
        elif what.startswith("pyqtgraph"):
            pg = sys.modules["pyqtgraph"]
            pg.CONFIG_OPTIONS.clear()
            pg.CONFIG_OPTIONS.update(old)
        else:
            from PySide6.QtWidgets import QApplication

            app = QApplication.instance()
            if what.endswith("font"):
                app.setFont(old)
            elif what.endswith("palette"):
                app.setPalette(old)
            else:
                app.setStyleSheet(old)
    after = _watched(qt_app)
    stuck = [k for k in changed if k in after and after[k] != before[k]]
    return changed, stuck


def _failing_test(path: str, tb) -> str:
    """The `test_…` function of `path` the traceback passed through, outermost first (the one the
    runner called), else the last line of `path` it passed through."""
    frames = [f for f in traceback.extract_tb(tb)
              if os.path.realpath(f.filename) == os.path.realpath(path)]
    for f in frames:
        if f.name.startswith("test_"):
            return f.name
    return f"{frames[-1].name} (line {frames[-1].lineno})" if frames else "module level"


class _ExitRefused(BaseException):
    pass


_REPO = os.path.dirname(_TESTS)
#: Qt classes a member patches (`QMessageBox.question = …`, `QDialog.exec = …`, `setattr(
#: track_dialog.QInputDialog, "getText", …)`): every class an assignment or setattr in the members
#: names, read off their source (2026-12-13), plus QDesktopServices, which the app opens links with.
_QT_PATCHED = (("PySide6.QtWidgets", ("QApplication", "QDialog", "QFileDialog", "QInputDialog",
                                      "QMessageBox")),
               ("PySide6.QtGui", ("QDesktopServices", "QFontDatabase", "QImage")))


def _patchable() -> dict[str, object]:
    """{label: namespace object} of every namespace a test monkeypatches: each loaded module of
    this checkout (studio/, tests/ helpers and test files imported by name) and the Qt dialog
    classes above."""
    out: dict[str, object] = {}
    for name, mod in list(sys.modules.items()):
        f = getattr(mod, "__file__", None) or ""
        if name != "__main__" and f.startswith(_REPO + os.sep) and "/.pixi/" not in f:
            out[name] = mod
    for modname, classes in _QT_PATCHED:
        mod = sys.modules.get(modname)
        for cls in classes if mod is not None else ():
            if hasattr(mod, cls):
                out[f"{modname}.{cls}"] = getattr(mod, cls)
    return out


def _snapshot() -> dict[str, tuple[object, dict]]:
    return {label: (ns, dict(vars(ns))) for label, ns in _patchable().items()}


def _restore(before: dict[str, tuple[object, dict]]) -> list[str]:
    """Put back every attribute a file REBOUND or added in a namespace that existed before it
    started; the `module.attr` names put back. In-place mutation (a dict a cache fills) is not
    seen: the forward-and-reversed proof is the check for that."""
    put_back = []
    for label, (ns, old) in before.items():
        now = vars(ns)
        # A package gains its submodules as attributes when they are imported: never removed. On a
        # Qt class, an added name is removed only when it shadows what a base class gives (a test's
        # `QMessageBox.exec = …` shadows QDialog.exec, `QApplication.clipboard = …` QGuiApplication's
        # — neither is in the subclass's own dict); anything else shiboken may add on a lookup stays.
        if isinstance(ns, type):
            added = [k for k in now if k not in old and _inherited(ns, k) not in (_MISSING, now[k])]
        else:
            added = [k for k in now if k not in old and not isinstance(now[k], types.ModuleType)]
        for key in added:
            if key.startswith("__"):
                continue
            put_back.append(f"{label}.{key} (added)")
            try:
                delattr(ns, key)
            except (AttributeError, TypeError):
                pass
        for key, value in old.items():
            if key.startswith("__") or now.get(key, _MISSING) is value:
                continue
            put_back.append(f"{label}.{key}")
            try:
                setattr(ns, key, value)
            except (AttributeError, TypeError):
                pass
    return put_back


def _inherited(cls: type, key: str) -> object:
    """What `cls.key` resolves to through its base classes alone, or `_MISSING`."""
    for base in cls.__mro__[1:]:
        if key in vars(base):
            return vars(base)[key]
    return _MISSING


def _restore_modules(before: dict[str, object]) -> list[str]:
    """A file that evicts or replaces a module in sys.modules (to prove an import is cycle-free,
    or to plant a fake `pacer`) leaves the next file a second copy of its classes: put the copy
    every other module already holds back."""
    put_back = []
    for name, mod in before.items():
        if sys.modules.get(name) is not mod:
            sys.modules[name] = mod
            put_back.append(f"sys.modules[{name!r}]")
    return put_back


_MISSING = object()


def _watchdog():
    """tests/_modal_watchdog.py as this process loaded it (by the hang dump or tests/_qtapp.py),
    or None."""
    return sys.modules.get("_modal_watchdog")


def run_file(path: str, qt_free: bool, strict: bool = False) -> tuple[bool, str]:
    """Run one test file through its own `__main__` runner, as a fresh process would; (ok, why).
    `strict`: a leak the runner put back (`_watched`) fails the file too (the by-hand proof)."""
    rel = os.path.relpath(path, os.path.dirname(_TESTS))
    saved_env, saved_cwd, saved_path = dict(os.environ), os.getcwd(), list(sys.path)
    saved_argv, real_exit = list(sys.argv), os._exit
    qt_before = _qt_loaded()
    namespaces = _snapshot()
    modules = {n: m for n, m in sys.modules.items() if n == "pacer" or n in namespaces}
    watched = _watched(not qt_free)
    windows = _top_levels()
    wd = _watchdog()
    tripped_before = len(wd._state["tripped"]) if wd is not None else 0
    jail = tempfile.mkdtemp(prefix="pacer-app-support-jail-")
    os.environ[_APP_SUPPORT_ENV] = jail
    sys.argv = [path]
    sys.path.insert(0, _TESTS)

    def _refuse_exit(code: int = 0) -> None:
        raise _ExitRefused(code)

    os._exit = _refuse_exit
    if wd is not None:
        # a tripped watchdog swaps os._exit for its own, which ends in this: refused the same way
        wd_real_exit, wd._real_exit = wd._real_exit, _refuse_exit
    ok, why = True, ""
    try:
        runpy.run_path(path, run_name="__main__")
    except SystemExit as exc:
        if exc.code not in (None, 0):
            ok, why = False, f"exit status {exc.code!r} (its own runner reported the failure above)"
    except _ExitRefused as exc:
        ok, why = False, (f"called os._exit({exc.args[0]!r}), which would end the bundle "
                          "unseen: a file that exits that way may not join a bundle")
    except BaseException as exc:  # noqa: BLE001 - a failing test is any exception at all
        sys.stdout.flush()
        traceback.print_exception(exc, file=sys.stderr)
        ok, why = False, _failing_test(path, exc.__traceback__)
    finally:
        sys.stdout.flush()
        sys.stderr.flush()
        # Its windows first, while its patches, environment and jail still stand: a closeEvent
        # may ask (a patched QMessageBox) or save (into the jail).
        try:
            closed, deleted = _close_windows(windows)
        except Exception as exc:  # noqa: BLE001 - reported; the restore below must still run
            closed, deleted = 0, 0
            print(f"bundle: {rel}: closing its windows failed: {exc!r}", flush=True)
        os._exit = real_exit
        if wd is not None:
            wd._real_exit = wd_real_exit
        os.chdir(saved_cwd)
        os.environ.clear()
        os.environ.update(saved_env)
        sys.path[:] = saved_path
        sys.argv = saved_argv
        shutil.rmtree(jail, ignore_errors=True)
        swapped = _restore_modules(modules)
        put_back = _restore(namespaces)
        leaked, stuck = _put_back_watched(watched, not qt_free)
    if closed or deleted:
        print(f"bundle: {rel} left {deleted} top-level widget(s); {closed} on screen closed, "
              f"{deleted} deleted", flush=True)
    if put_back:
        print(f"bundle: {rel} left {len(put_back)} patched name(s); put back: "
              + ", ".join(put_back[:12]) + (" …" if len(put_back) > 12 else ""), flush=True)
    for what in leaked:
        print(f"BUNDLE LEAK: {rel}: {what}"
              f"{' — NOT put back' if what in stuck else ' (put back)'}", file=sys.stderr,
              flush=True)
    tripped = len(wd._state["tripped"]) - tripped_before if wd is not None else 0
    if tripped:
        # A standalone process stays tripped (it rejects every later dialog at once, and exits 1);
        # here that would reject the NEXT file's dialogs for this file's fault. This file fails by
        # name, and the next starts with a clean record.
        wd._state["tripped"].clear()
        wd._state["seen"] = None
        if ok:
            ok, why = False, (f"the modal watchdog rejected {tripped} dialog(s) nobody closed "
                              "(its `==== MODAL WATCHDOG` banner above says what each said)")
    if ok and stuck:
        ok, why = False, (f"changed {', '.join(stuck)} and the runner could not put it back, so "
                          "every file after it would inherit it")
    if ok and strict and leaked:
        ok, why = False, (f"leaked {', '.join(leaked)} (put back; --strict fails a leak: undo it "
                          "in the file)")
    if ok and swapped:
        # Putting the module back cannot undo it: what the file imported meanwhile holds the
        # second copy's classes, and a later file's patch of the first copy misses them.
        ok, why = False, (f"replaced {', '.join(swapped)} in sys.modules, so modules imported "
                          "after it hold a second copy of its classes; it stays alone")
    if ok and qt_free and not qt_before and _qt_loaded():
        ok, why = False, ("brought Qt into a Qt-free bundle (PySide6/pyqtgraph in sys.modules "
                          "after it): move it to a window bundle")
    if ok and _core_app_only():
        ok, why = False, ("made a QCoreApplication/QGuiApplication, not a QApplication: every "
                          "widget file after it in the process would crash; it stays alone")
    return ok, why if ok else f"{rel}::{why}"


def preimport(qt_free: bool) -> list[str]:
    """Import every studio module the bundle may touch BEFORE its first file, so each file's
    snapshot holds them all: a module a file imports first is otherwise not in the snapshot, and
    its patch of it (`prefs._app_support_dir = …`) would reach the next file (tests/test_bundles.py
    plants exactly that). A `qtfree` bundle imports only the modules from which no Qt is
    reachable, by the layering contract tests/test_layering.py pins (`QT_REACHING`); a window
    bundle imports them all (`studio/dev/` is out of the app and out of scope)."""
    import importlib

    import test_layering

    if _REPO not in sys.path:
        # appended: the repo's C++ `pacer/` is a namespace package, which the built bindings (a
        # regular one) outrank wherever it sits (tests/test_bindings_import.py)
        sys.path.append(_REPO)
    names = []
    for sub in ("", "overlay"):
        folder = os.path.join(_REPO, "studio", sub)
        for f in sorted(os.listdir(folder)):
            stem = f.removesuffix(".py")
            if not f.endswith(".py") or stem == "__main__":
                continue
            key = f"{sub}/{stem}" if sub else stem
            if qt_free and (sub or key in test_layering.QT_REACHING):
                continue      # overlay/layout is Qt-free, but its package's __init__ is not
            names.append(".".join(p for p in ("studio", sub, stem) if p and p != "__init__"))
    for name in names:
        importlib.import_module(name)
    return names


def _path(stem_or_path: str) -> str:
    """A stem names tests/<stem>.py; anything with a separator is a path (the guard's plants)."""
    if os.sep in stem_or_path:
        return os.path.abspath(stem_or_path)
    return os.path.join(_TESTS, f"{stem_or_path.removesuffix('.py')}.py")


def run(name: str, stems: list[str], strict: bool = False) -> int:
    qt_free = name.startswith(QT_FREE_PREFIX)
    t_all = time.perf_counter()
    loaded = preimport(qt_free)
    if not qt_free:
        # The themed QApplication first, as tests/_qtapp.py makes it, so the font registration
        # it does (theme.register_fonts rebinding theme.UI_STACK, _fonts_registered …) is in
        # every file's snapshot. Made by a member instead, it was put back after that member,
        # and the next one measured its labels in the fallback font (2026-12-13, window5).
        from _qtapp import themed_app

        themed_app()
    print(f"bundle {name}: {len(loaded)} studio modules imported"
          f"{'' if qt_free else ', the themed QApplication made'} first "
          f"({time.perf_counter() - t_all:.2f} s)", flush=True)
    if qt_free and _qt_loaded():
        print(f"bundle {name}: Qt is loaded before the first file (a studio module outside "
              "QT_REACHING reaches it: tests/test_layering.py)", file=sys.stderr)
        return 1
    failed: list[str] = []
    done, finished = 0, False
    try:
        for i, stem in enumerate(stems, 1):
            path = _path(stem)
            rel = os.path.relpath(path, os.path.dirname(_TESTS))
            print(f"\n=== bundle {name} [{i}/{len(stems)}]: {rel}", flush=True)
            t0 = time.perf_counter()
            ok, why = run_file(path, qt_free, strict)
            done = i
            secs = time.perf_counter() - t0
            print(f"=== bundle {name} [{i}/{len(stems)}]: {rel} "
                  f"{'passed' if ok else 'FAILED'} in {secs:.2f} s", flush=True)
            if not ok:
                failed.append(why)
                print(f"BUNDLE FAILED: {why}", file=sys.stderr, flush=True)
        finished = True
    finally:
        # Whatever ends the loop early in Python (an interrupt between files, an error in the
        # runner's own restore), the file it was in fails by name and every file it never reached
        # is named: a bundle never drops a file silently. (A crash of the process itself shows
        # in the last `=== bundle … [i/n]` line, and CTest fails it.)
        if not finished:
            rels = [os.path.relpath(_path(s), os.path.dirname(_TESTS)) for s in stems[done:]]
            if rels:
                print(f"BUNDLE FAILED: {rels[0]}::the runner stopped in it (the traceback "
                      "follows)", file=sys.stderr, flush=True)
            for rel in rels[1:]:
                print(f"BUNDLE NOT RUN: {rel}", file=sys.stderr, flush=True)
    total = time.perf_counter() - t_all
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 2**20  # bytes on macOS
    if failed:
        print(f"\nbundle {name}: {len(failed)} of {len(stems)} files FAILED ({total:.1f} s, "
              f"peak RSS {peak:.0f} MB):", file=sys.stderr)
        for why in failed:
            print(f"  BUNDLE FAILED: {why}", file=sys.stderr)
        return 1
    print(f"\nbundle {name}: all {len(stems)} files passed ({total:.1f} s, peak RSS "
          f"{peak:.0f} MB)")
    return 0


def main(argv: list[str]) -> int:
    if argv[:1] == ["--list"]:
        for name, stems in read_bundles().items():
            print(f"{PREFIX}{name}: {' '.join(stems)}")
        return 0
    reverse, strict = "--reverse" in argv, "--strict" in argv
    argv = [a for a in argv if a not in ("--reverse", "--strict")]
    if argv[:1] == ["--files"]:
        # an ad-hoc list; `--qtfree` holds it to the Qt-free rule
        qt_free = "--qtfree" in argv
        stems = [a for a in argv[1:] if a != "--qtfree"]
        name = f"{QT_FREE_PREFIX}-adhoc" if qt_free else "adhoc"
    elif len(argv) == 1 and not argv[0].startswith("-"):
        bundles = read_bundles()
        name = argv[0].removeprefix(PREFIX)
        if name not in bundles:
            print(f"no bundle {name!r} in {BUNDLES_FILE}: {sorted(bundles)}", file=sys.stderr)
            return 2
        stems = list(bundles[name])
    else:
        print("usage: python tests/_bundle.py <name> [--reverse] [--strict] | --list | "
              "--files [--qtfree] [--reverse] [--strict] test_a test_b …", file=sys.stderr)
        return 2
    return run(name, stems[::-1] if reverse else stems, strict)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
