"""The suite's time budget, read from a finished run: `pixi run test-budget [log]`.

The owner's ruling (2026-12-12): `pixi run test` must take 2-3 minutes. This reads the per-test
seconds of a FINISHED run and prints, against that target,
  * the projected wall time at the run's parallelism, max(sum / lanes, slowest), which is what
    the -j6 run on the dev Mac costs once the lanes are busy (tests/README.md: "the floor is the
    sum of the test-seconds over the lanes, not the slowest test"; pyproject.toml has why six);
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
LANES = 6
# A registration's seconds in a -j6 run of the whole suite on the dev Mac, the local default since
# cool/tests-sweeps-in-slow-tier (pyproject.toml has why six). 20 s for any registration not named
# below: a test that needs more is named here, in the pull request that makes it so. The named ones
# are TODAY'S debt, not an allowance. Each is max(1.5x its wall alone, its seconds in a green -j6
# run of `test` (2026-12-13, 221 registrations, 1554 s summed)), rounded up to 5 s; a file that
# lands at the default or under is not named. "Alone" is the file's runner timed by itself, warm
# synthetic cache, where it was measured that day (test_lap_column_width 21.3 s,
# test_debrief_landing 15.2, test_stats 23.4, test_footage_checks 14.7 without its three
# build-listing tests, test_the_marker_stays_in_its_lap 17.5, test_fullscreen_readout 17.2,
# test_frame_step 14.6, test_load_lifecycle 15.4, test_synth_gopro 18.7, and the eight files
# cool/tests-sweeps-in-slow-tier touched, test_coaching 27.9 and test_coaching_panel_layout
# 22.0 with their every-width sweeps back per PR); for the rest it is ESTIMATED as its -j6 seconds - 1.4 (a
# loaded run costs a registration ~1.0x its time alone + 1.4 s, tests/_bundle.py), and none of
# those rose. Those eight files take their -j6 seconds scaled by alone after / before. The one
# budget that rose, test_the_marker_stays_in_its_lap 25 -> 30, rose on its measurement: 1.5 x
# 17.5 s alone is 26.3 s. cool/ci-under-45s-each (2026-12-13) split four files and cut a second
# open from test_race_controller's window: the files it touched take 1.5x their wall alone on its
# tree (warm cache, load ~2.3): test_quickest_passes 22.5 s, test_quickest_strips_and_compares
# 19.5, test_coaching 17.1 (test_coaching_docked_page 10.2: the default), test_quickest_sectors
# 20.1 (test_quickest_sector_compares 8.0), test_export_video 18.2, test_export_watchdog 14.8,
# test_race_controller 20.9. cool/tests-wait-on-the-condition (2026-12-13), alone, warm cache, the
# file's runner: test_the_marker_stays_in_its_lap 17.5 -> 3.0 s (its drags fire their release
# timer instead of sleeping 1.2 s each) is at the default and no longer named;
# test_coaching_panel_layout 18.2 s, 1.5x is 27.3: 35 -> 30. cool/tests-share-loads (2026-12-13),
# alone, warm cache: test_quickest_passes 22.9 -> 20.6 s (1.5x 30.9: stays 35),
# test_quickest_strips_and_compares 21.8 -> 17.3 (26.0: stays 30), test_compare_pass_clips
# 11.6 -> 6.0 (the default; never named).
# A `bundle.<name>` (tests/bundles.txt) is a registration like any other and has this default too:
# each is ~8-11 s alone on the dev Mac (2026-12-13), so ~10-13 s in the suite. Its members' own
# registrations are skipped by the suite (`-LE bundled`) and so never appear in a run's log.
DEFAULT_BUDGET_S = 20.0
BUDGET_S: dict[str, float] = {
    "test_quickest_passes": 35.0,
    "test_central_view_realqt": 60.0,
    "test_quickest_sectors": 35.0,
    "test_export_video": 30.0,
    "test_race_controller": 35.0,
    "test_coaching": 30.0,
    "test_quickest_strips_and_compares": 30.0,
    "test_export_watchdog": 25.0,
    "test_stats": 40.0,
    "test_video_view_compare": 40.0,
    "test_export_gates": 40.0,
    "test_export_e2e": 40.0,
    "test_lap_column_width": 35.0,
    "test_footage_checks": 35.0,
    "test_export_ghost": 35.0,
    "test_export_pass": 35.0,
    "test_coaching_panel_layout": 30.0,
    "test_export_broadcast": 30.0,
    "test_fullscreen_readout": 30.0,
    "test_synth_gopro": 30.0,
    "test_measured_figures": 25.0,
    "test_debrief_landing": 25.0,
    "test_export_pipeline": 25.0,
    "test_debrief_lands_right": 25.0,
    "test_frame_step": 25.0,
    "test_load_lifecycle": 25.0,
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
