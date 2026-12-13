"""No idle OpenBLAS pool, in the app or in any test registration.

WHY. numpy's OpenBLAS starts one worker per core when it loads (seven extra on the dev Mac's
eight), and `studio.BLAS_THREADS`' setter only caps the threads a call USES: the idle workers
still spun in sched_yield after the import and around every later BLAS call. Measured on
2026-12-13, alone on the dev Mac, a whole session-loading test file (tests/test_coaching.py)
took 87.6 CPU s with the pool against 32.5 s without it (57.5 -> 33.8 s wall), and every
interpreter a test starts paid ~1.8 CPU s for it at import (tests/test_footage_checks.py starts
48). The suite is CPU-bound at -j8, so that burn was wall time. `OPENBLAS_NUM_THREADS=1`, read
once when the library loads, starts no pool: studio/__init__.py sets it before it imports numpy
(the app imports that package first), and tests/CMakeLists.txt gives it to every registration,
whose test file may import numpy before studio.

HOW IT IS MEASURED. The process's own thread count (macOS `proc_pidinfo`, PROC_PIDTASKINFO), in
a fresh interpreter with the variable removed from its environment: after `import studio` and
numpy it must equal a plain numpy import with the variable set, and a plain numpy import without
it must have more (the control: the measurement sees a pool when there is one).
"""
import os
import subprocess
import sys

_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# The child prints its own thread count after importing what it is given. proc_taskinfo is six
# uint64 then twelve int32; pti_threadnum is the tenth int32, at byte 84 of its 96.
_COUNT = """
import ctypes, os, sys
sys.path.insert(0, {repo!r})
for m in {mods!r}:
    __import__(m)
buf = ctypes.create_string_buffer(96)
assert ctypes.CDLL("/usr/lib/libproc.dylib").proc_pidinfo(os.getpid(), 4, ctypes.c_uint64(0), buf, 96) == 96
print(int.from_bytes(buf.raw[84:88], "little"), os.environ.get("OPENBLAS_NUM_THREADS"))
"""


def _threads(mods: tuple[str, ...], blas_env: str | None) -> tuple[int, str]:
    env = {k: v for k, v in os.environ.items() if k != "OPENBLAS_NUM_THREADS"}
    if blas_env is not None:
        env["OPENBLAS_NUM_THREADS"] = blas_env
    out = subprocess.run([sys.executable, "-c", _COUNT.format(repo=_REPO, mods=mods)], env=env,
                         capture_output=True, text=True, timeout=60, check=True).stdout.split()
    return int(out[0]), out[1]


def test_importing_studio_starts_no_blas_pool():
    pooled, _ = _threads(("numpy",), None)
    bare, _ = _threads(("numpy",), "1")
    if pooled == bare:          # a one-core machine starts no pool: nothing to tell apart
        print(f"test_importing_studio_starts_no_blas_pool SKIPPED ({os.cpu_count()} cores, no pool)")
        return
    got, said = _threads(("studio", "numpy"), None)
    assert got == bare and said == "1", (
        f"`import studio` then numpy left {got} threads (OPENBLAS_NUM_THREADS={said}); numpy alone "
        f"has {bare} with no BLAS pool and {pooled} with one. studio/__init__.py must set "
        "OPENBLAS_NUM_THREADS=1 BEFORE anything imports numpy")
    print(f"test_importing_studio_starts_no_blas_pool OK ({got} threads; {pooled} with a pool)")


def test_every_registration_runs_without_a_blas_pool():
    """CTest gives every registration the variable (the loop at the end of tests/CMakeLists.txt),
    conftest.py a by-hand pytest run. PACER_TEST_CACHE is set by both: a bare `python` run of this
    file has neither and is not a registration."""
    if not os.environ.get("PACER_TEST_CACHE"):
        print("test_every_registration_runs_without_a_blas_pool SKIPPED (not run by CTest or pytest)")
        return
    assert os.environ.get("OPENBLAS_NUM_THREADS") == "1", (
        f"this registration runs with OPENBLAS_NUM_THREADS={os.environ.get('OPENBLAS_NUM_THREADS')!r}: "
        "tests/CMakeLists.txt's last environment loop must give every Python registration "
        "OPENBLAS_NUM_THREADS=1, or a test file importing numpy before studio starts the pool")
    print("test_every_registration_runs_without_a_blas_pool OK")


if __name__ == "__main__":
    test_importing_studio_starts_no_blas_pool()
    test_every_registration_runs_without_a_blas_pool()
    print("ALL OK")
