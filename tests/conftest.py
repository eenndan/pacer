"""pytest over tests/, for LOCAL iteration: `pixi run python -m pytest tests/test_x.py -k <name>`.

CTest runs every file as a plain script (`python tests/test_x.py`), and that is the gate; pytest is
not (ARCH-7: studio/docs/refused-2026-09.md §18 has the measurements). This file makes a by-hand
pytest run as safe as that script run, and makes it run the same tests:

* THE JAIL. `studio/app_support.py` jails a process CTest started (PACER_APP_SUPPORT_JAIL is on
  every registration) or one whose entry script is a file in tests/. Under pytest the entry script
  is pytest's own `__main__.py`, so without this line a by-hand run resolves the owner's REAL
  app-support directory. It is set here, before pytest imports any test module.
  tests/test_app_support_jail.py pins it.
* What a registration's environment gives each file: offscreen Qt, and the built bindings first on
  sys.path (the repo's C++ `pacer/` directory would otherwise shadow them) — only when this tree
  HAS built them: in an unbuilt worktree the env's deployed `pacer` is imported instead, and one
  stderr line says so (studio/dev/_bindings.py). And the interpreter's own `bin/` on PATH, where
  the env keeps ffmpeg and ffprobe: an agent starting the env's python directly has it nowhere else.
* What each file's own runner does: leave out its FOOTAGE_CHECKS, SOAK_CHECKS, SLOW_CHECKS and
  VIDEOTOOLBOX_CHECKS (each runs as its own `footage.` / `soak.` / `slow.` / `videotoolbox.<check>`
  registration; the soak alone is ~113 s), and run a test that
  names `monkeypatch_restore` inside its module's `_Restore()` (the export test files).
* The hang dump (tests/_hang_dump.py), when asked for: `PACER_HANG_DUMP=60 pixi run python -m
  pytest -s …` prints the running test and every thread's stack at ~54 s (without `-s` pytest
  captures it into the test's report). A by-hand run has no timeout to beat, so without the
  variable nothing is armed.
"""
import os
import sys

import _hang_dump
import pytest

os.environ.setdefault("PACER_APP_SUPPORT_JAIL", "1")
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# The synthetic-recording cache every CTest registration gets (studio/dev/synth_cache.py), under
# the git-ignored build/ (CTest's is build/Release/test-cache).
os.environ.setdefault("PACER_TEST_CACHE", os.path.join(_REPO, "build", "test-cache"))
# No idle OpenBLAS pool, as every registration (tests/CMakeLists.txt; studio/__init__.py says why).
os.environ["OPENBLAS_NUM_THREADS"] = "1"
_ENV_BIN = os.path.dirname(sys.executable)
if _ENV_BIN not in os.environ.get("PATH", "").split(os.pathsep):
    os.environ["PATH"] = os.pathsep.join(p for p in (_ENV_BIN, os.environ.get("PATH")) if p)


def _load_bindings_module():
    """studio/dev/_bindings.py, loaded by its path so the repo root never joins sys.path here."""
    import importlib.util

    spec = importlib.util.spec_from_file_location(
        "_pacer_tree_bindings", os.path.join(_REPO, "studio", "dev", "_bindings.py"))
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


_BINDINGS_MODULE = _load_bindings_module()
_BINDINGS = _BINDINGS_MODULE.tree_bindings(_REPO)
if _BINDINGS is not None and _BINDINGS not in sys.path:
    sys.path.insert(0, _BINDINGS)
_hang_dump.arm_from_environment()
if os.environ.get("PACER_WAIT_LOG") == "sites":
    import _qtwait  # noqa: F401 — times every wait per call site, a Qt-free file's sleeps too


def pytest_terminal_summary(terminalreporter):
    """pytest captures the stderr line conftest's import wrote: repeat it where a run ends."""
    if _BINDINGS_MODULE.NOTE:
        terminalreporter.write_line(_BINDINGS_MODULE.NOTE)


def _by_registration(item) -> bool:
    """A check its file's runner leaves out because CTest runs it under its own name."""
    module = getattr(item, "module", None)
    own = (getattr(module, "FOOTAGE_CHECKS", ()) + getattr(module, "SOAK_CHECKS", ())
           + getattr(module, "SLOW_CHECKS", ()) + getattr(module, "VIDEOTOOLBOX_CHECKS", ()))
    return getattr(item, "obj", None) in own


def pytest_collection_modifyitems(config, items):
    left_out = [item for item in items if _by_registration(item)]
    if left_out:
        config.hook.pytest_deselected(items=left_out)
        items[:] = [item for item in items if not _by_registration(item)]


@pytest.fixture
def monkeypatch_restore(request):
    """What the export files' runners do for a test that names this argument: run it inside the
    module's `_Restore()`, which puts back every module global its mocks replace."""
    with request.module._Restore():
        yield request.module.monkeypatch_restore
