"""Slow checks: a RE-MEASUREMENT that takes minutes, each its own CTest registration, off the PR path.

THE RULING (2026-12-13). The owner ruled `pixi run test` must take 2-3 minutes. Three checks in
the suite re-run a measurement rather than guard a behaviour — the statistical luck re-measure in
test_quickest_passes (~34 s at -j4), the four refusal probes test_measured_figures re-runs (~20 s)
and the 20-recording lap-column sweep in test_lap_column_width (~45 s alone; a 4-recording
version that fails on each defect the sweep was built for stays in that file's ordinary run,
with both habit branches). He ruled those
three into a `slow` tier.

THE SWEEP RULING (the campaign's orchestrator, 2026-12-13, applying the owner's 2-3 minutes). The
per-PR gate proves each behaviour ONCE on a representative case; exhaustive repetition of the
same assertion over a matrix (sizes x counts x seeds x palettes x start fractions) belongs here.
A test function moves its FULL matrix here only when it takes >= 4 s alone, is such a sweep, and
keeps a per-PR cut in its file that reaches every distinct branch the matrix reaches (each cut
says why each point is there), with a planted app defect the cut still catches shown in its pull
request (cool/tests-sweeps-in-slow-tier: ten sweeps of seven files). The slow registration runs
the WHOLE matrix, cut included. A behaviour guard never moves here, and anything else is proposed
with its seconds, not moved.

The mechanism is the soak's, exactly (tests/test_compare_lifecycle.py). A file lists its slow
checks in `SLOW_CHECKS`; each is a registration `slow.<check>` running `<file>.py --slow <check>`
(`add_slow_test` in tests/CMakeLists.txt, `LABELS slow`, SKIP_RETURN_CODE 77). It runs only where
`PACER_SLOW=1`: `pixi run test-slow`, and CI on pushes to main, tags, manual runs and the weekly
schedule (the soak's condition, .github/workflows/ci.yml). Everywhere else — `pixi run test`,
`test-fast`, CI on a pull request — it exits 77 and CTest reports it SKIPPED by name: a skip is
not a pass, and the gate report names it. A file's ordinary run leaves its SLOW_CHECKS out, and so
does pytest (tests/conftest.py). tests/test_slow_checks.py holds declarations and registrations
one to one, and the release checklist (AGENTS.md) runs `pixi run test-slow` before a tag.
"""
from __future__ import annotations

import os
import sys
import traceback

# tests/CMakeLists.txt sets this as SKIP_RETURN_CODE on every `add_slow_test` registration.
SKIP_RETURN_CODE = 77
FLAG = "--slow"
ENV = "PACER_SLOW"


def requested(argv: list[str] | None = None) -> bool:
    """Whether this process was started as one slow registration (`--slow <check>`)."""
    return FLAG in (sys.argv if argv is None else argv)


def run(checks, argv: list[str] | None = None, call=None) -> int:
    """Run the ONE check `--slow <name>` names; return the exit code: 0 passed, 1 failed,
    `SKIP_RETURN_CODE` where ENV is unset or empty, 2 for a name that is not one of `checks` or an
    ENV value other than "1" (a misspelt `PACER_SLOW=yes` must not quietly skip what it asked to
    run). `call(fn)` runs it — a file passes its own wrapper when a check needs one."""
    argv = sys.argv if argv is None else argv
    by_name = {fn.__name__: fn for fn in checks}
    i = argv.index(FLAG)
    name = argv[i + 1] if i + 1 < len(argv) else ""
    fn = by_name.get(name)
    if fn is None:
        print(f"FAIL {FLAG} {name!r}: not a slow check of this file (it has {sorted(by_name)})")
        return 2
    value = os.environ.get(ENV, "").strip()
    if value != "1":
        if value:
            print(f"FAIL {name}: {ENV}={value!r} — the one value it takes is '1'")
            return 2
        print(f"SKIPPED {name}: a slow check, run where {ENV}=1 — `pixi run test-slow`, "
              "and CI on pushes to main, tags, manual runs and the weekly schedule")
        return SKIP_RETURN_CODE
    try:
        (call or (lambda f: f()))(fn)
    except Exception as exc:  # noqa: BLE001 — any failure of the check is the check failing
        traceback.print_exc()
        print(f"FAIL {name}: {exc}")
        return 1
    print(f"ok  {name}")
    return 0
