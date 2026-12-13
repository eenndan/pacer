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
`-LE bundled`, so there it runs once, inside its bundle, while `ctest -R '^test_x$'`, `test-core`,
`test-ciworld` and pytest still run it alone, unchanged. tests/test_bundles.py holds all of it.

WHAT A FILE GETS OF ITS OWN, as a fresh process would give it:
  * its own module globals (run_path executes the file anew) and `sys.argv == [its path]`; the
    working directory, `os.environ` and `sys.path` it started with are put back after it;
  * its own app-support jail: a fresh temp dir exported as PACER_APP_SUPPORT_DIR for its run and
    removed after it (studio/app_support.py), so one file's library or prefs never reach the next;
  * every module attribute it REBOUND is put back — `studio.prefs._app_support_dir = …`,
    `QMessageBox.question = …` left patched by a file's last test — in each module of this
    checkout and the Qt dialog classes, and the log says which (`put back: …`);
  * the windows it left on screen are hidden (not closed or deleted: see `_hide_windows`).
What it does NOT get is a fresh copy of what a module mutated in place (a cache dict filling), or
a QApplication of its own: a window bundle shares one, themed by tests/_qtapp.py — that IS the
floor saved. So a file joins a bundle only once the bundle passes in file order AND reversed.

REFUSED AT RUN TIME, each failing the file by name: a file that brings Qt into a `qtfree*` bundle
(read off sys.modules after it, not by grep); one that calls `os._exit` (it would end the bundle
with status 0, the files after it never run); one that makes a QCoreApplication or
QGuiApplication (every widget file after it would crash); one that evicts or replaces a module in
sys.modules (what it imported meanwhile holds a second copy of that module's classes).

A FAILURE NAMES THE FILE AND THE TEST. The file's traceback prints as it would standalone (with
`tests/<file>.py`, the line, and the `test_…` function); the runner then prints
`BUNDLE FAILED: tests/<file>.py::<test function>`, goes on to the next file, so one red file does
not hide another, repeats every failure at the end and exits 1.

THE HANG DUMP (tests/_hang_dump.py) is armed once for the whole process against the bundle's own
TIMEOUT and names the running `test_…` function and its file, as for any registration. The modal
watchdog is armed once and fails the bundle the same way it fails a file.

By hand: `python tests/_bundle.py <name> [--reverse]`; `--list` prints the bundles;
`--files [--qtfree] [--reverse] test_a test_b …` runs an ad-hoc list (a stem, or a path).
"""
from __future__ import annotations

import os
import re
import runpy
import shutil
import sys
import tempfile
import time
import traceback
import types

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


def _hide_windows() -> int:
    """Hide every top-level window a file left on screen; the number it found.

    Hide, never close or delete: a process exit closes nothing (a file's half-built window — a
    bare `StudioWindow.__new__` — raises from its own closeEvent), and deleting a widget whose
    Python wrapper a finished file still holds, or one of Qt's own (a tooltip, a popup), crashed
    the process (bus error, 2026-12-13). Hidden, it is neither the active window nor a modal the
    next file can meet; the wrappers die with the process, as they did standalone."""
    if "PySide6.QtWidgets" not in sys.modules:
        return 0
    from PySide6.QtWidgets import QApplication

    if QApplication.instance() is None:
        return 0
    shown = [w for w in QApplication.topLevelWidgets() if w is not None and w.isVisible()]
    for w in shown:
        try:
            w.hide()
        except Exception:  # noqa: BLE001 - a half-built window's own hideEvent; it is hidden
            pass
    return len(shown)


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
#: Qt classes whose static methods a test patches to answer a dialog (QMessageBox.question …).
_QT_PATCHED = (("PySide6.QtWidgets", ("QMessageBox", "QFileDialog", "QInputDialog",
                                      "QApplication")),
               ("PySide6.QtGui", ("QDesktopServices",)))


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
        # An added name is removed from a module only: shiboken fills a Qt class's dict lazily on
        # first lookup, and a package gains its submodules as attributes when they are imported.
        added = [] if isinstance(ns, type) else [
            k for k in now if k not in old and not isinstance(now[k], types.ModuleType)]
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


def run_file(path: str, qt_free: bool) -> tuple[bool, str]:
    """Run one test file through its own `__main__` runner, as a fresh process would; (ok, why)."""
    rel = os.path.relpath(path, os.path.dirname(_TESTS))
    saved_env, saved_cwd, saved_path = dict(os.environ), os.getcwd(), list(sys.path)
    saved_argv, real_exit = list(sys.argv), os._exit
    qt_before = _qt_loaded()
    namespaces = _snapshot()
    modules = {n: m for n, m in sys.modules.items() if n == "pacer" or n in namespaces}
    jail = tempfile.mkdtemp(prefix="pacer-app-support-jail-")
    os.environ[_APP_SUPPORT_ENV] = jail
    sys.argv = [path]
    sys.path.insert(0, _TESTS)

    def _refuse_exit(code: int = 0) -> None:
        raise _ExitRefused(code)

    os._exit = _refuse_exit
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
        os._exit = real_exit
        sys.stdout.flush()
        sys.stderr.flush()
        os.chdir(saved_cwd)
        os.environ.clear()
        os.environ.update(saved_env)
        sys.path[:] = saved_path
        sys.argv = saved_argv
        shutil.rmtree(jail, ignore_errors=True)
        swapped = _restore_modules(modules)
        put_back = _restore(namespaces)
    if put_back:
        print(f"bundle: {rel} left {len(put_back)} patched name(s); put back: "
              + ", ".join(put_back[:12]) + (" …" if len(put_back) > 12 else ""), flush=True)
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
    left = _hide_windows()
    if left:
        print(f"bundle: {rel} left {left} window(s) on screen; hidden", flush=True)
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


def run(name: str, stems: list[str]) -> int:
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
    failed = []
    for i, stem in enumerate(stems, 1):
        path = _path(stem)
        rel = os.path.relpath(path, os.path.dirname(_TESTS))
        print(f"\n=== bundle {name} [{i}/{len(stems)}]: {rel}", flush=True)
        t0 = time.perf_counter()
        ok, why = run_file(path, qt_free)
        secs = time.perf_counter() - t0
        print(f"=== bundle {name} [{i}/{len(stems)}]: {rel} "
              f"{'passed' if ok else 'FAILED'} in {secs:.2f} s", flush=True)
        if not ok:
            failed.append(why)
            print(f"BUNDLE FAILED: {why}", file=sys.stderr, flush=True)
    total = time.perf_counter() - t_all
    if failed:
        print(f"\nbundle {name}: {len(failed)} of {len(stems)} files FAILED ({total:.1f} s):",
              file=sys.stderr)
        for why in failed:
            print(f"  BUNDLE FAILED: {why}", file=sys.stderr)
        return 1
    print(f"\nbundle {name}: all {len(stems)} files passed ({total:.1f} s)")
    return 0


def main(argv: list[str]) -> int:
    if argv[:1] == ["--list"]:
        for name, stems in read_bundles().items():
            print(f"{PREFIX}{name}: {' '.join(stems)}")
        return 0
    reverse = "--reverse" in argv
    argv = [a for a in argv if a != "--reverse"]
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
        print("usage: python tests/_bundle.py <name> [--reverse] | --list | "
              "--files [--qtfree] [--reverse] test_a test_b …", file=sys.stderr)
        return 2
    return run(name, stems[::-1] if reverse else stems)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
