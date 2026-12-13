"""The suite's time budget, read from a finished run: `pixi run test-budget [log]`.

The owner's ruling (2026-12-12): `pixi run test` must take 2-3 minutes. This reads the per-test
seconds of a FINISHED run and prints, against that target,
  * the projected wall time at the run's parallelism, max(sum / lanes, slowest), which is what
    the -j8 run on the dev Mac costs once the lanes are busy (tests/README.md: "the floor is the
    sum of the test-seconds over the lanes, not the slowest test"; pyproject.toml has why eight);
  * every registration over its budget (`BUDGET_S`, or `DEFAULT_BUDGET_S`), slowest first;
  * the slowest registrations, so the next speed-up is scoped by seconds.
It exits 1 when the projection is over `TARGET_WALL_S` or any registration is over its budget.

A REPORT, NOT A GATE. A test in the suite cannot time the run it is part of (its own log is half
written) and would gate on the PREVIOUS run's times, which CI never has; and the same suite runs
1.5x apart between CI runner VMs (tests/README.md, 2026-11-20). A timing gate under that noise
either flakes or carries so much headroom it catches nothing. So the times are read here, from a
run that ended, and tests/test_test_budget.py holds only what does not vary: the parser, the
arithmetic, and that every budget names a real test file.

Sources, first found: the path given; else `build/Release/Testing/Temporary/LastTest.log`, CTest's
record of the last run (only a full run's record means anything: a `ctest -R x` run overwrites
it with one test, and the report then says how many registrations it saw). Both CTest's console
lines (`12/306 Test  #45: test_x ....   Passed   12.34 sec`, what a saved gate log holds) and
LastTest.log's `Test time =   12.34 sec` blocks are read. Skipped and not-run registrations
count 0 s.
"""
from __future__ import annotations

import argparse
import os
import re
import sys

_REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
LAST_TEST_LOG = os.path.join("build", "Release", "Testing", "Temporary", "LastTest.log")
TARGET_WALL_S = 180.0
LANES = 8
# A registration's seconds in a -j8 run of the whole suite on the dev Mac (M1 Pro, 16 GB), the
# local default since 2026-12-13 (pyproject.toml). 20 s for any registration not named below: a
# test that needs more is named here, in the pull request that makes it so. The named ones are
# TODAY'S debt, not an allowance: each was its 0.51.0 gate time (-j4) scaled by what it measured
# alone before and after cool/tests-in-three-minutes (2026-12-12), +25 %, rounded up to 5 s — a
# ceiling it may not grow past while the next pull requests bring it down (cool/tests-in-three-
# minutes-2 scaled test_quickest_passes, test_lap_column_width and test_measured_figures again).
# cool/tests-eight-lanes moved the unit to -j8, where the heavy tests run ~20-30 % slower than at
# -j4: a budget under 1.25x its time in the 2026-12-13 -j8 run (1c701aa4) became that, rounded up
# to 5 s, and the five unnamed registrations that run passed 16 s in were named the same way.
# test_lap_column_width carries the +1.7 s its odd seed added (alone) on top of that run's 35.0 s.
# cool/tests-export-family scaled four export files the same way (their -j8 seconds in that
# run x what each measured alone after / before, +25 %): test_export_pill_budget fell under
# the default and is no longer named.
# cool/tests-less-cpu took the idle OpenBLAS pool out of every registration (studio/__init__.py):
# five budgets went down by the file's after/before ratio alone (2026-12-13; of its wall and its CPU
# ratios, the one nearer 1), times 1.25, rounded up to 5 s, and never under 1.5x the file's wall
# alone after (a -j8 second is slower than one alone), rounded up to 5 s — test_coaching
# 57.5 -> 32.6 s alone (so 50), test_lap_column_width 32.0 -> 21.3, test_debrief_landing
# 24.2 -> 15.2, test_stats 24.4 -> 23.4 (CPU 34.6 -> 24.0), test_footage_checks 52.4 -> 14.6 CPU s
# in its 48 interpreters, 14.7 s wall alone without its three tests that list a build's
# registrations (which a worktree with no build cannot run).
# A `bundle.<name>` (tests/bundles.txt) is a registration like any other and has this default too:
# each is ~8-11 s alone on the dev Mac (2026-12-13), and a -j8 run costs a registration ~1.0x its
# time alone + 1.4 s (tests/_bundle.py), so ~10-13 s. Its members' own registrations are skipped
# by the suite (`-LE bundled`) and so never appear in a run's log.
DEFAULT_BUDGET_S = 20.0
BUDGET_S: dict[str, float] = {
    "test_quickest_passes": 100.0,
    "test_lap_column_width": 35.0,
    "test_quickest_sectors": 105.0,
    "test_coaching": 50.0,
    "test_export_broadcast": 80.0,
    "test_central_view_realqt": 65.0,
    "test_measured_figures": 30.0,
    "test_export_video": 70.0,
    "test_race_controller": 50.0,
    "test_stats": 50.0,
    "test_footage_checks": 35.0,
    "test_video_view_compare": 55.0,
    "test_export_ghost": 45.0,
    "test_fullscreen_readout": 40.0,
    "test_export_gates": 50.0,
    "test_export_e2e": 75.0,
    "test_pb_toast": 35.0,
    "test_export_level_gap": 40.0,
    "test_debrief_landing": 25.0,
    "test_export_pass": 45.0,
    "test_coaching_panel_layout": 40.0,
    "test_export_pipeline": 45.0,
    "test_frame_step": 30.0,
    "test_corners": 30.0,
    "test_load_lifecycle": 30.0,
    "test_export_corner_cards": 30.0,
    "test_export_track_date": 30.0,
    "test_debrief_lands_right": 25.0,
    "test_the_marker_stays_in_its_lap": 25.0,
    "test_second_launch_carry": 25.0,
    "test_stats_no_sideways_scroll": 25.0,
    "test_compare_pass_clips": 25.0,
    "test_second_launch": 25.0,
    "test_debrief_compares_the_corner": 25.0,
    "test_a_seek_lands_in_its_lap": 25.0,
    "test_export_pass_compare": 25.0,
    "test_synth_gopro": 35.0,
    "test_a_quit_never_ends_in_a_crash": 25.0,
    "test_first_run_path": 25.0,
    "test_focus_list": 25.0,
}

_CONSOLE = re.compile(r"^\s*\d+/\d+\s+Test\s+#\d+:\s+(\S+)\s+\.*\s*(.*?)\s+([\d.]+)\s+sec\s*$")
_LAST_NAME = re.compile(r"^\d+/\d+\s+Testing:\s+(\S+)\s*$")
_LAST_TIME = re.compile(r'^Test time =\s+([\d.]+)\s+sec\s*$')


def parse(text: str) -> dict[str, float]:
    """{registration: seconds} from CTest console output or a LastTest.log."""
    out: dict[str, float] = {}
    name = None
    for line in text.splitlines():
        m = _CONSOLE.match(line)
        if m:
            out[m.group(1)] = 0.0 if "Skipped" in m.group(2) or "Not Run" in m.group(2) \
                else float(m.group(3))
            continue
        m = _LAST_NAME.match(line)
        if m:
            name = m.group(1)
            continue
        m = _LAST_TIME.match(line)
        if m and name is not None:
            out.setdefault(name, float(m.group(1)))
            name = None
    return out


def budget(name: str) -> float:
    """A `footage.*` check has none: it re-measures a published figure on a real recording, runs
    only where that recording is (never in CI), and takes what the recording takes. It still
    counts in the wall."""
    if name.startswith("footage."):
        return float("inf")
    return BUDGET_S.get(name, DEFAULT_BUDGET_S)


def projected_wall(times: dict[str, float], lanes: int = LANES) -> float:
    """What a run at `lanes` costs once its lanes are busy: the summed seconds over the lanes, or
    the slowest registration if that is longer."""
    if not times:
        return 0.0
    return max(sum(times.values()) / lanes, max(times.values()))


def over_budget(times: dict[str, float]) -> list[tuple[str, float, float]]:
    return sorted(((n, s, budget(n)) for n, s in times.items() if s > budget(n)),
                  key=lambda r: -r[1])


def report(times: dict[str, float], source: str, top: int = 15) -> tuple[str, bool]:
    wall = projected_wall(times)
    over = over_budget(times)
    lines = [f"{source}: {len(times)} registrations, {sum(times.values()):.0f} s summed",
             f"  projected wall at -j{LANES}: {wall:.0f} s (target {TARGET_WALL_S:.0f} s)"
             + ("" if wall <= TARGET_WALL_S else f", {wall - TARGET_WALL_S:.0f} s over")]
    if over:
        lines.append(f"  over budget ({len(over)}):")
        lines += [f"    {n:<52} {s:7.1f} s  budget {b:.0f} s" for n, s, b in over]
    lines.append(f"  slowest {min(top, len(times))}:")
    for n, s in sorted(times.items(), key=lambda kv: -kv[1])[:top]:
        lines.append(f"    {n:<52} {s:7.1f} s")
    return "\n".join(lines), wall <= TARGET_WALL_S and not over


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m studio.dev.test_budget",
                                 description=__doc__.split("\n")[0])
    ap.add_argument("log", nargs="?", help="a saved ctest console log (default: LastTest.log)")
    args = ap.parse_args(argv)
    path = args.log or os.path.join(_REPO, LAST_TEST_LOG)
    if not os.path.isfile(path):
        print(f"no run to read: {path} does not exist (run `pixi run test` first)")
        return 2
    with open(path, encoding="utf-8", errors="replace") as f:
        times = parse(f.read())
    text, ok = report(times, path)
    print(text)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
