"""Bundles: every test file runs exactly once, a failure names its file and test, and isolation holds.

tests/_bundle.py runs several small test files in one process (`bundle.<name>`, listed in
tests/bundles.txt) so the start-up floor is paid once per bundle; each member keeps its own
registration, labelled `bundled`, which `pixi run test` and `test-fast` skip with `-LE bundled`.
A scheme like that fails quietly in a handful of ways, and this file holds each:

  * A FILE RUNS NOWHERE, OR TWICE. Every tests/test_*.py is either alone or in exactly one
    bundle; the suite tasks carry `-LE bundled` (without it every member runs twice); the build
    registers one `bundle.<name>` per bundle and labels every member `bundled` — and, listed from
    the build, every test file is run by exactly one registration that the suite selects.
  * A MEMBER NEEDED ITS OWN REGISTRATION. No member is in the exceptions table of
    tests/CMakeLists.txt but `_no_qt` / `_no_bindings` (whose dropped variables cost a test
    nothing), and none is named by a pixi task's `-R` / `-E` — test-core, test-ciworld, golden and
    test-fast select by registration name, so a bundled name there would select, or exclude, a
    different set than it did.
  * A MEMBER ENDS OR POISONS THE PROCESS. `os._exit` (the bundle ends with status 0, the files
    after it never run), its own faulthandler timer (it replaces the hang dump's backup for the
    whole bundle), a QCoreApplication/QGuiApplication (every widget file after it crashes),
    evicting a module from sys.modules (later files patch one copy, the app holds another). Each
    is refused at run time by the runner, on a plant here; all but the eviction are read in the
    members' source too (one that puts the same module back is harmless: only identity tells).
  * A FAILURE IS SWALLOWED OR UNNAMED. A planted failing test exits the bundle 1 with
    `BUNDLE FAILED: <file>::<test function>` and its traceback naming both, and the file after it
    still runs.
  * ONE FILE'S STATE REACHES THE NEXT. A planted file sets an environment variable, changes
    directory, patches a studio module, and writes into its app-support jail; another moves the
    time zone, the warnings filters, the root logger and numpy's error state; in a window bundle
    one patches each kind of Qt class the members patch, the app font and a pyqtgraph option, and
    leaves a window on screen. The next file sees none of it and a different jail; each leak is
    printed `BUNDLE LEAK`, and fails under `--strict`.
  * A DIALOG'S BLAME LANDS ON THE WRONG FILE. The modal watchdog's rejection fails the file whose
    dialog it was, and the next file's dialog is judged afresh, not rejected at once.
  * A FILE IS DROPPED SILENTLY. A runner stopped in the middle names the file and every file
    after it (`BUNDLE NOT RUN`).

What it does NOT prove is that two real members never interact through a cache filled in place:
that is the forward-and-reversed `--strict` proof every bundle passed when it was made
(tests/bundles.txt), re-run by hand whenever a file joins. Budget: ~11 s (ten planted qtfree
children ~0.5 s each, one window child ~4 s with its 1 s watchdog, and one `ctest --show-only`);
no Qt in this process, no bindings.

Run: python tests/test_bundles.py
"""
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import tomllib

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

import _bundle  # noqa: E402

#: The exceptions-table lists a member may sit in: each only DROPS a variable the test never reads.
HARMLESS_EXCEPTIONS = {"_no_qt", "_no_bindings"}
#: The suite tasks, which must skip the members' own registrations.
SUITE_TASKS = ("test", "test-fast")
_BUNDLE_NAME = re.compile(r"(qtfree|window)\d+")
#: Source shapes that end or poison a shared process (each refused at run time by the runner too).
POISON = {
    r"\bos\._exit\(": "os._exit ends the bundle with status 0; the files after it never run",
    r"\bfaulthandler\.dump_traceback_later\(": "its own faulthandler timer replaces the hang "
                                                "dump's backup for the whole bundle",
    r"\bQ(Core|Gui)Application\(": "a QCoreApplication/QGuiApplication: no widget can be built "
                                    "after it in the process",
}
# Evicting a module is refused at run time only: a file that swaps `pacer` for a plant and puts
# the same module object back in a `finally` (tests/test_golden_hermetic.py) is harmless, and only
# the identity check after it can tell the two apart.


def _test_files() -> list[str]:
    return sorted(n[:-3] for n in os.listdir(HERE) if n.startswith("test_") and n.endswith(".py"))


def _cmake() -> str:
    with open(os.path.join(HERE, "CMakeLists.txt"), encoding="utf-8") as f:
        return f.read()


def _cmake_list(text: str, name: str) -> set[str]:
    m = re.search(rf"^set\({name}\s+(.*?)\)", text, re.S | re.M)
    if not m:
        return set()
    words = m.group(1).split()
    return set(words[::2]) if name == "_cost" else set(words)   # _cost is name/seconds pairs


def _tasks() -> dict:
    with open(os.path.join(ROOT, "pyproject.toml"), "rb") as f:
        return tomllib.load(f)["tool"]["pixi"]["tasks"]


def _argv(task) -> list[str]:
    cmd = task if isinstance(task, (str, list)) else task.get("cmd", "")
    return list(cmd) if isinstance(cmd, list) else shlex.split(cmd)


def _members() -> dict[str, str]:
    """{test file stem: its bundle}."""
    return {stem: name for name, stems in _bundle.read_bundles().items() for stem in stems}


# ------------------------------------------------------------------------------ the list
def test_the_list_is_well_formed():
    """Every bundle name is `qtfree<n>` or `window<n>`, every member a tests/test_*.py, listed
    once in all, and each list sorted. A grammar error is refused, as CMake refuses it."""
    bundles = _bundle.read_bundles()
    assert bundles, "tests/bundles.txt defines no bundle"
    files = set(_test_files())
    problems, seen = [], {}
    for name, stems in bundles.items():
        if not _BUNDLE_NAME.fullmatch(name):
            problems.append(f"{name}: a bundle is named qtfree<n> or window<n>")
        if not stems:
            problems.append(f"{name}: lists no file")
        if stems != sorted(stems):
            problems.append(f"{name}: not sorted")
        for stem in stems:
            if stem not in files:
                problems.append(f"{name}: {stem} is not a tests/test_*.py")
            if stem in seen:
                problems.append(f"{stem} is listed in {seen[stem]} and in {name}")
            seen[stem] = name
    assert not problems, "tests/bundles.txt:\n  " + "\n  ".join(problems)
    with tempfile.TemporaryDirectory() as tmp:
        for bad in ("window1: test_a\n", "window1:\ntest_a\n", "    test_a\n",
                    "window1:\n    test_a  # why\n"):
            path = os.path.join(tmp, "b.txt")
            with open(path, "w", encoding="utf-8") as f:
                f.write(bad)
            try:
                _bundle.read_bundles(path)
            except ValueError:
                continue
            raise AssertionError(f"the parser accepted a line CMake refuses: {bad!r}")
    print(f"test_the_list_is_well_formed OK ({len(bundles)} bundles, {len(seen)} files)")


def test_every_test_file_runs_in_exactly_one_registration():
    """From the source: alone, or in one bundle; the suite tasks skip the members' own
    registrations; the build reads tests/bundles.txt and labels the members. A new test file is
    alone by default, with no edit anywhere (tests/bundles.txt says why)."""
    members = _members()
    files = _test_files()
    alone = [f for f in files if f not in members]
    assert len(alone) + len(members) == len(files) and set(members) <= set(files)
    tasks = _tasks()
    for name in SUITE_TASKS:
        argv = _argv(tasks[name])
        pairs = list(zip(argv, argv[1:], strict=False))
        assert ("-LE", _bundle.BUNDLED_LABEL) in pairs, (
            f"`{name}` must skip the bundled files' own registrations (`-LE "
            f"{_bundle.BUNDLED_LABEL}`), or each runs twice: {shlex.join(argv)!r}")
    others = [n for n, t in tasks.items() if n not in SUITE_TASKS
              and any(a == _bundle.BUNDLED_LABEL for a in _argv(t))]
    assert not others, f"only the suite tasks skip the bundled label: {others}"
    cmake = _cmake()
    for needle in ("file(STRINGS ${CMAKE_CURRENT_SOURCE_DIR}/bundles.txt",
                   f"PROPERTIES LABELS {_bundle.BUNDLED_LABEL})",
                   "add_test(NAME bundle.${_bundle}"):
        assert needle in cmake, f"tests/CMakeLists.txt lost {needle!r}"
    # the bundles register before the hang-dump and jail loops, which arm every registration
    assert cmake.index("bundles.txt") < cmake.index("# HANG DUMPS.") < cmake.index("# KEEP THIS LAST.")
    print(f"test_every_test_file_runs_in_exactly_one_registration OK ({len(alone)} alone, "
          f"{len(members)} in {len(set(members.values()))} bundles)")


def _task_names() -> dict[str, set[str]]:
    """{task: names its -R / -E regexes select}, as test_parallel_suite reads them."""
    out = {}
    for name, task in _tasks().items():
        argv = _argv(task)
        if not any(os.path.basename(a) == "ctest" for a in argv):
            continue
        names = set()
        for flag, regex in zip(argv, argv[1:], strict=False):
            if flag in ("-R", "-E", "--tests-regex", "--exclude-regex"):
                names |= set(re.findall(r"test_\w+", regex))
        out[name] = names
    return out


def test_no_member_needs_a_registration_of_its_own():
    """The rule for joining, in the source: no exceptions-table entry but the harmless two, no
    task names it, nothing in it ends or poisons the process."""
    cmake = _cmake()
    table = {n: _cmake_list(cmake, n) for n in re.findall(r"^set\((_[a-z_0-9]+)\b", cmake, re.M)
             if n not in ("_pytests", "_bundles", "_env", "_bundle_lines")}
    assert {"_no_media", "_ctest", "_cost", "_timeout_120"} <= set(table), sorted(table)
    problems = []
    for stem, bundle in sorted(_members().items()):
        for lst, names in table.items():
            if lst not in HARMLESS_EXCEPTIONS and stem in names:
                problems.append(f"{stem} ({bundle}) is in {lst}: it needs its own registration")
        for task, names in _task_names().items():
            if stem in names:
                problems.append(f"{stem} ({bundle}) is named by `{task}`: a bundled name there "
                                "selects a different set")
        with open(os.path.join(HERE, f"{stem}.py"), encoding="utf-8") as f:
            src = f.read()
        for pattern, why in POISON.items():
            if re.search(pattern, src):
                problems.append(f"{stem} ({bundle}): {why}")
    assert not problems, "a bundled file breaks the rule (tests/bundles.txt):\n  " + "\n  ".join(
        problems)
    print(f"test_no_member_needs_a_registration_of_its_own OK ({len(_members())} members)")


# ------------------------------------------------------------------------------ the runner
def _plant(tmp: str, name: str, body: str) -> str:
    path = os.path.join(tmp, f"test_{name}.py")
    with open(path, "w", encoding="utf-8") as f:
        f.write(f"import os, sys\nsys.path.insert(0, {ROOT!r})\n{body}")
    return path


def _bundle_run(*args: str, env: dict[str, str] | None = None) -> subprocess.CompletedProcess:
    env = dict(os.environ, PACER_APP_SUPPORT_JAIL="1", QT_QPA_PLATFORM="offscreen", **(env or {}))
    for var in ("PACER_HANG_DUMP", "PACER_APP_SUPPORT_DIR"):
        env.pop(var, None)
    return subprocess.run([sys.executable, os.path.join(HERE, "_bundle.py"), *args],
                          capture_output=True, text=True, timeout=120, env=env)


def test_a_failure_names_the_file_and_the_test():
    """ctest --output-on-failure shows the child's output: the traceback names the file and the
    function, `BUNDLE FAILED: <file>::<test>` follows it and is repeated at the end, the exit status
    is 1, and the file after the red one still ran."""
    with tempfile.TemporaryDirectory() as tmp:
        red = _plant(tmp, "red", "def test_fine():\n    pass\n\ndef test_boom():\n"
                                 "    assert 1 + 1 == 3, 'planted'\n\n"
                                 "if __name__ == '__main__':\n    test_fine()\n    test_boom()\n")
        own = _plant(tmp, "own_runner", "if __name__ == '__main__':\n    print('one FAILED')\n"
                                        "    sys.exit(1)\n")
        after = _plant(tmp, "after", "if __name__ == '__main__':\n    print('AFTER RAN')\n")
        proc = _bundle_run("--files", red, own, after)
    out = proc.stdout + proc.stderr
    assert proc.returncode == 1, (proc.returncode, out[-3000:])
    assert re.search(r'File ".*test_red\.py", line \d+, in test_boom', out), out[-3000:]
    assert "AssertionError: planted" in out, out[-3000:]
    assert out.count("test_red.py::test_boom") == 2, out[-3000:]
    assert "test_own_runner.py::exit status 1" in out, out[-3000:]
    assert "AFTER RAN" in out and "2 of 3 files FAILED" in out, out[-3000:]
    print("test_a_failure_names_the_file_and_the_test OK")


def test_what_ends_or_poisons_a_process_is_refused():
    """Each refusal of the runner, on a plant: os._exit, Qt in a qtfree bundle (and only the file
    that brought it is blamed), a module evicted from sys.modules. And the source scan sees each
    shape it claims to."""
    with tempfile.TemporaryDirectory() as tmp:
        exits = _plant(tmp, "exits", "if __name__ == '__main__':\n    os._exit(0)\n")
        after = _plant(tmp, "after", "if __name__ == '__main__':\n    print('AFTER RAN')\n")
        proc = _bundle_run("--files", exits, after)
        out = proc.stdout + proc.stderr
        assert proc.returncode == 1 and "called os._exit(0)" in out and "AFTER RAN" in out, out
        qt = _plant(tmp, "qt", "import PySide6.QtCore\n")
        plain = _plant(tmp, "plain", "x = 1\n")
        proc = _bundle_run("--files", "--qtfree", plain, qt, after)
        out = proc.stdout + proc.stderr
        assert proc.returncode == 1 and "test_qt.py::brought Qt" in out, out
        assert "test_plain.py::" not in out and "test_after.py::" not in out, out
        loads = _plant(tmp, "loads", "import studio.chapters\n")
        evicts = _plant(tmp, "evicts", "del sys.modules['studio.chapters']\n"
                                       "import studio.chapters\n")
        swaps_back = _plant(tmp, "swaps_back", "saved = sys.modules['studio.chapters']\n"
                                               "sys.modules['studio.chapters'] = object()\n"
                                               "sys.modules['studio.chapters'] = saved\n")
        proc = _bundle_run("--files", loads, swaps_back, evicts)
        out = proc.stdout + proc.stderr
        assert proc.returncode == 1 and "test_evicts.py::replaced sys.modules['studio.chapters']" \
            in out, out
        assert "test_swaps_back.py::" not in out, out
    for pattern in POISON:
        assert any(re.search(pattern, s) for s in (
            "os._exit(0)", "faulthandler.dump_traceback_later(9)", "QCoreApplication([])",
            "QGuiApplication([])")), pattern
    assert not any(re.search(p, "QCoreApplication.instance() or QApplication([])")
                   for p in POISON), "the scan flags the ordinary themed-app idiom"
    print("test_what_ends_or_poisons_a_process_is_refused OK")


def test_one_files_state_never_reaches_the_next():
    """File 1 sets a variable, changes directory, appends to sys.path, patches a studio module's
    seam, and writes into its jail; file 2 sees none of it, and resolves a different jail. The
    runner says what it put back."""
    with tempfile.TemporaryDirectory() as tmp:
        note = os.path.join(tmp, "jail.txt")
        first = _plant(tmp, "first", (
            "from studio import app_support, prefs\n"
            f"os.environ['PACER_BUNDLE_PLANT'] = '1'\nos.chdir({tmp!r})\nsys.path.append('/x')\n"
            "prefs._app_support_dir = lambda: '/nowhere'\n"
            "jail = app_support.resolve()\n"
            "open(os.path.join(jail, 'library.json'), 'w').write('{}')\n"
            f"open({note!r}, 'w').write(jail)\n"))
        second = _plant(tmp, "second", (
            "from studio import app_support, prefs\n"
            "assert 'PACER_BUNDLE_PLANT' not in os.environ, 'the environment leaked'\n"
            f"assert os.getcwd() != {tmp!r}, 'the directory leaked'\n"
            "assert '/x' not in sys.path, 'sys.path leaked'\n"
            "assert prefs._app_support_dir() != '/nowhere', 'the patch leaked'\n"
            f"assert app_support.resolve() != open({note!r}).read(), 'the jail was shared'\n"
            "assert not os.path.exists(os.path.join(app_support.resolve(), 'library.json'))\n"
            "print('SECOND CLEAN')\n"))
        proc = _bundle_run("--files", first, second)
        out = proc.stdout + proc.stderr
        assert proc.returncode == 0 and "SECOND CLEAN" in out, out[-3000:]
        assert "put back: studio.prefs._app_support_dir" in out, out[-3000:]
        with open(note, encoding="utf-8") as f:
            assert not os.path.exists(f.read()), "file 1's jail outlived it"
    print("test_one_files_state_never_reaches_the_next OK")


def test_process_state_a_file_changes_is_put_back_and_named():
    """The state no namespace holds: file 1 moves the time zone (`time.tzset`), turns warnings
    into errors, sets the root logger's level and numpy's error state; file 2 sees none of it.
    Each is printed `BUNDLE LEAK: <file>: <what>`; the bundle passes, and `--strict` (the by-hand
    proof) fails the leaking file by name."""
    with tempfile.TemporaryDirectory() as tmp:
        leaks = _plant(tmp, "leaks", (
            "import logging, time, warnings\nimport numpy as np\n"
            "os.environ['TZ'] = 'Pacific/Kiritimati'\ntime.tzset()\n"
            "warnings.simplefilter('error')\nlogging.getLogger().setLevel(5)\n"
            "np.seterr(all='raise')\n"))
        clean = _plant(tmp, "clean", (
            "import logging, time, warnings\nimport numpy as np\n"
            "assert time.tzname != ('+14', '+14'), 'the time zone leaked'\n"
            "assert warnings.filters[0][0] != 'error', 'the warnings filter leaked'\n"
            "assert logging.getLogger().level != 5, 'the root level leaked'\n"
            "assert np.geterr()['divide'] != 'raise', 'np.seterr leaked'\n"
            "print('CLEAN CLEAN')\n"))
        proc = _bundle_run("--files", "--qtfree", leaks, clean)
        out = proc.stdout + proc.stderr
        assert proc.returncode == 0 and "CLEAN CLEAN" in out, out[-3000:]
        for what in ("the time zone", "the warnings filters", "the root logger's level",
                     "numpy's error state"):
            assert re.search(rf"BUNDLE LEAK: \S*test_leaks\.py: {re.escape(what)}.*\(put back\)",
                             out), (what, out[-3000:])
        assert "test_clean.py: " not in out, out[-3000:]
        proc = _bundle_run("--files", "--qtfree", "--strict", leaks, clean)
        out = proc.stdout + proc.stderr
        assert proc.returncode == 1 and "test_leaks.py::leaked the time zone" in out, out[-3000:]
        assert "CLEAN CLEAN" in out and "1 of 2 files FAILED" in out, out[-3000:]
    print("test_process_state_a_file_changes_is_put_back_and_named OK")


def test_a_window_files_qt_state_and_dialogs_stay_its_own():
    """In a window bundle: file 1 patches a Qt class of every kind the members patch (an own
    method, an inherited one, a static), changes the app font and a pyqtgraph option, and leaves a
    window on screen; file 2 sees the real classes, font and option, and no window. File 3 opens a
    dialog nobody closes: the modal watchdog (1 s here) rejects it and THAT file fails; file 4's
    dialog, closed by its own timer after a watchdog poll, is not rejected for file 3's fault."""
    patched = (("PySide6.QtWidgets", "QDialog", "exec"), ("PySide6.QtWidgets", "QMessageBox", "exec"),
               ("PySide6.QtWidgets", "QApplication", "clipboard"),
               ("PySide6.QtGui", "QImage", "save"), ("PySide6.QtGui", "QFontDatabase", "families"))
    with tempfile.TemporaryDirectory() as tmp:
        patch = "".join(f"from {m} import {c}\n{c}.{a} = lambda *a, **k: 'PLANT'\n"
                        for m, c, a in patched)
        first = _plant(tmp, "qt_first", patch + (
            "import pyqtgraph as pg\nfrom PySide6.QtGui import QFont\n"
            "from PySide6.QtWidgets import QWidget\n"
            "QApplication.instance().setFont(QFont('Courier', 31))\n"
            "pg.setConfigOption('antialias', 'PLANT')\n"
            "w = QWidget()\nw.setObjectName('plant_window')\nw.show()\n"))
        check = "".join(f"from {m} import {c}\nassert {c}.{a}.__name__ != '<lambda>', "
                        f"'{c}.{a} leaked'\n" for m, c, a in patched)
        second = _plant(tmp, "qt_second", check + (
            "import pyqtgraph as pg\n"
            "assert QApplication.instance().font().pointSize() != 31, 'the app font leaked'\n"
            "assert pg.getConfigOption('antialias') != 'PLANT', 'the pyqtgraph option leaked'\n"
            "assert not [w for w in QApplication.topLevelWidgets()\n"
            "            if w.objectName() == 'plant_window'], 'the window outlived its file'\n"
            "print('QT CLEAN')\n"))
        hangs = _plant(tmp, "modal_hangs", (
            "from PySide6.QtWidgets import QMessageBox\n"
            "box = QMessageBox()\nbox.setText('nobody closes me')\nbox.exec()\n"))
        later = _plant(tmp, "modal_later", (
            "from PySide6.QtCore import QTimer\nfrom PySide6.QtWidgets import QMessageBox\n"
            "box = QMessageBox()\nbox.setText('closed by my own timer')\n"
            "QTimer.singleShot(1500, box.accept)\n"
            "assert box.exec() == 1, 'rejected for an earlier file'\nprint('LATER ACCEPTED')\n"))
        proc = _bundle_run("--files", first, second, hangs, later, env={
            "PACER_MODAL_WATCHDOG_S": "1"})
    out = proc.stdout + proc.stderr
    assert proc.returncode == 1, (proc.returncode, out[-4000:])
    assert "QT CLEAN" in out and "LATER ACCEPTED" in out, out[-4000:]
    for m, c, a in patched:
        assert f"{m}.{c}.{a}" in out, (f"{c}.{a} was not put back", out[-4000:])
    assert re.search(r"BUNDLE LEAK: \S*test_qt_first\.py: the QApplication's font", out), out[-4000:]
    assert re.search(r"BUNDLE LEAK: \S*test_qt_first\.py: pyqtgraph's config", out), out[-4000:]
    assert re.search(r"test_qt_first\.py left 1 top-level widget\(s\); 1 on screen closed, "
                     r"1 deleted", out), out[-4000:]
    assert "test_modal_hangs.py::the modal watchdog rejected 1 dialog(s)" in out, out[-4000:]
    assert "1 of 4 files FAILED" in out, out[-4000:]
    print("test_a_window_files_qt_state_and_dialogs_stay_its_own OK")


def test_a_bundle_stopped_early_names_what_it_did_not_run():
    """An interrupt in the middle of a file ends the loop in Python: every file after it is
    printed `BUNDLE NOT RUN`, and the bundle does not exit 0."""
    with tempfile.TemporaryDirectory() as tmp:
        stops = _plant(tmp, "stops", "raise KeyboardInterrupt\n")
        never = _plant(tmp, "never", "print('NEVER RAN')\n")
        # a KeyboardInterrupt from a file is a failure of that file, like any exception …
        proc = _bundle_run("--files", "--qtfree", stops, never)
        out = proc.stdout + proc.stderr
        assert proc.returncode == 1 and "NEVER RAN" in out, out[-3000:]
        # … but one that breaks the runner's own bookkeeping (here: `warnings.filters` rebound to
        # None, which the leak check cannot read) stops the loop: that file fails by name, and
        # the rest is named
        breaks = _plant(tmp, "breaks", "import warnings\nwarnings.filters = None\n")
        proc = _bundle_run("--files", "--qtfree", breaks, never)
        out = proc.stdout + proc.stderr
    assert proc.returncode != 0 and "NEVER RAN" not in out, out[-3000:]
    assert re.search(r"BUNDLE FAILED: \S*test_breaks\.py::the runner stopped", out), out[-3000:]
    assert re.search(r"BUNDLE NOT RUN: \S*test_never\.py", out), out[-3000:]
    print("test_a_bundle_stopped_early_names_what_it_did_not_run OK")


# ------------------------------------------------------------------------------ the build
def test_the_build_runs_every_file_exactly_once_in_the_suite():
    """Listed from this build: one `bundle.<name>` per bundle (LABELS bundle, its TIMEOUT, the
    jail, the hang dump), every member's own registration labelled `bundled`, and — over what
    `-LE bundled` selects — every tests/test_*.py run by exactly one registration."""
    ctest = os.environ.get("PACER_CTEST_COMMAND") or shutil.which("ctest") or os.path.join(
        ROOT, ".pixi", "envs", "default", "bin", "ctest")
    build = os.environ.get("PACER_CTEST_DIR") or os.path.join(ROOT, "build", "Release")
    assert os.path.isfile(ctest) and os.path.isdir(build), (
        f"cannot list the registered tests (ctest={ctest}, build dir={build}). Run this through "
        "ctest, or build first — this check must not pass by finding nothing to check")
    proc = subprocess.run([ctest, "--test-dir", build, "--show-only=json-v1"], capture_output=True,
                          text=True, timeout=120)
    assert proc.returncode == 0, proc.stderr[-2000:]
    tests = json.loads(proc.stdout)["tests"]
    props = {t["name"]: {p["name"]: p["value"] for p in t.get("properties", [])} for t in tests}
    commands = {t["name"]: [str(c) for c in t.get("command", [])] for t in tests}
    bundles, members = _bundle.read_bundles(), _members()
    problems = []
    for name in bundles:
        reg = _bundle.PREFIX + name
        if reg not in props:
            problems.append(f"{reg} is not registered")
            continue
        p, cmd = props[reg], commands[reg]
        if "bundle" not in p.get("LABELS", []):
            problems.append(f"{reg} lacks LABELS bundle")
        if float(p.get("TIMEOUT", 0)) != 120:
            problems.append(f"{reg} TIMEOUT {p.get('TIMEOUT')}, not 120")
        if cmd[-2:] != [os.path.join(HERE, "_bundle.py"), name] and not (
                cmd[-1] == name and cmd[-2].endswith("_bundle.py")):
            problems.append(f"{reg} runs {cmd}")
        env = p.get("ENVIRONMENT", [])
        if "PACER_APP_SUPPORT_JAIL=1" not in env or "PACER_HANG_DUMP=120" not in env:
            problems.append(f"{reg} is not jailed and armed: {env}")
    extra = [n for n in props if n.startswith(_bundle.PREFIX)
             and n.removeprefix(_bundle.PREFIX) not in bundles]
    problems += [f"{n} is registered but not in tests/bundles.txt" for n in extra]
    runs: dict[str, list[str]] = {f: [] for f in _test_files()}
    for name, p in props.items():
        labels = p.get("LABELS", [])
        if name in members and _bundle.BUNDLED_LABEL not in labels:
            problems.append(f"{name} is bundled but its own registration is not labelled "
                            f"{_bundle.BUNDLED_LABEL}: it runs twice")
        if name not in members and _bundle.BUNDLED_LABEL in labels:
            problems.append(f"{name} is labelled {_bundle.BUNDLED_LABEL} but in no bundle: it "
                            "runs nowhere")
        if _bundle.BUNDLED_LABEL in labels or labels and set(labels) & {"footage", "soak",
                                                                         "slow", "videotoolbox"}:
            continue
        if name.startswith(_bundle.PREFIX):
            for stem in bundles.get(name.removeprefix(_bundle.PREFIX), []):
                runs[stem].append(name)
        elif name in runs:
            runs[name].append(name)
    problems += [f"{f} runs in {len(r)} registrations of the suite: {r}"
                 for f, r in runs.items() if len(r) != 1]
    assert not problems, "\n  ".join(["the build's bundles are out of step:"] + problems[:20])
    print(f"test_the_build_runs_every_file_exactly_once_in_the_suite OK ({len(tests)} "
          f"registrations; {len(runs)} files, each once)")


if __name__ == "__main__":
    test_the_list_is_well_formed()
    test_every_test_file_runs_in_exactly_one_registration()
    test_no_member_needs_a_registration_of_its_own()
    test_a_failure_names_the_file_and_the_test()
    test_what_ends_or_poisons_a_process_is_refused()
    test_one_files_state_never_reaches_the_next()
    test_process_state_a_file_changes_is_put_back_and_named()
    test_a_window_files_qt_state_and_dialogs_stay_its_own()
    test_a_bundle_stopped_early_names_what_it_did_not_run()
    test_the_build_runs_every_file_exactly_once_in_the_suite()
