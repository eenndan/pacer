"""The suite's time budget report (studio/dev/test_budget.py) reads what a run recorded, right.

The report is `pixi run test-budget`, not a gate: why is in its module docstring. What is held here
does not depend on the machine's load: the two log formats parse to the same seconds, skipped
registrations count nothing, the projection is max(sum / lanes, slowest) at the level `pixi run
test` runs, a registration over its budget is named, and every budget names a test file that
exists (a renamed or deleted file must take its budget with it, or the table quietly stops
covering anything).

Pure: no Qt, no bindings, no files of its own. Run: python tests/test_test_budget.py
"""
import os
import sys
import tomllib

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from studio.dev import test_budget as tb  # noqa: E402

_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

_CONSOLE = """\
Test project /x/build/Release
      Start  1: test_lap_column_width
  1/4 Test  #1: test_lap_column_width ..........   Passed  207.43 sec
  2/4 Test  #7: test_layering ..................   Passed    3.10 sec
  3/4 Test #300: soak.test_toggle_compare_repeatedly_does_not_crash ...***Skipped   0.01 sec
  4/4 Test #12: test_coaching ..................***Failed   96.72 sec
"""

_LAST_TEST = """\
1/2 Testing: test_lap_column_width
1/2 Test: test_lap_column_width
Command: "python" "tests/test_lap_column_width.py"
Output:
----------------------------------------------------------
ALL 7 LAP COLUMN TESTS PASSED
<end of output>
Test time = 207.43 sec
----------------------------------------------------------
Test Passed.
2/2 Testing: test_layering
Test time =   3.10 sec
"""


def test_both_log_formats_read_the_same_seconds():
    console = tb.parse(_CONSOLE)
    assert console == {"test_lap_column_width": 207.43, "test_layering": 3.10,
                       "soak.test_toggle_compare_repeatedly_does_not_crash": 0.0,
                       "test_coaching": 96.72}, console
    last = tb.parse(_LAST_TEST)
    assert last == {"test_lap_column_width": 207.43, "test_layering": 3.10}, last
    print("ok parse: console and LastTest.log agree; a skip counts 0 s; a failure keeps its time")


def test_the_projection_is_the_lanes_or_the_slowest():
    with open(os.path.join(_REPO, "pyproject.toml"), "rb") as f:
        level = tomllib.load(f)["tool"]["pixi"]["tasks"]["test"]["env"]["CTEST_PARALLEL_LEVEL"]
    assert tb.LANES == int(level), (
        f"`pixi run test` runs {level} at once but the report projects {tb.LANES} lanes: move "
        "LANES with it, and re-cut BUDGET_S in that unit")
    assert tb.projected_wall({}) == 0.0
    assert tb.projected_wall({f"t{i}": 10.0 for i in range(8)}) == 10.0
    assert tb.projected_wall({"a": 100.0, "b": 4.0}) == 100.0        # one long test bounds it
    assert tb.projected_wall({f"t{i}": 8.0 for i in range(100)}) == 100.0
    assert tb.projected_wall({f"t{i}": 8.0 for i in range(100)}, lanes=4) == 200.0
    print("ok projection: max(sum / 8, slowest)")


def test_a_registration_over_its_budget_is_named_and_fails_the_report():
    slow = tb.DEFAULT_BUDGET_S + 1.0
    times = {"test_brand_new": slow, "test_layering": 1.0}
    assert tb.over_budget(times) == [("test_brand_new", slow, tb.DEFAULT_BUDGET_S)]
    assert not tb.over_budget({"footage.accuracy_mk": 600.0})     # a footage check has none
    text, ok = tb.report(times, "log")
    assert not ok and "test_brand_new" in text and "over budget (1)" in text, text
    named = next(iter(tb.BUDGET_S))
    text, ok = tb.report({named: tb.BUDGET_S[named]}, "log")
    assert ok, text                                     # AT its budget is within it
    text, ok = tb.report({f"t{i}": 10.0 for i in range(200)}, "log")
    assert not ok and "over" in text, text              # each within budget, the wall is not
    print("ok budget: over-budget registrations and an over-target wall fail the report")


def test_every_budget_names_a_test_file():
    missing = [n for n in tb.BUDGET_S
               if not os.path.isfile(os.path.join(_REPO, "tests", n.split(".")[-1] + ".py"))]
    assert not missing, f"budgets for test files that do not exist: {missing}"
    assert all(b > tb.DEFAULT_BUDGET_S for b in tb.BUDGET_S.values()), \
        "a named budget at or under the default is noise: drop it"
    print(f"ok table: {len(tb.BUDGET_S)} named budgets, each a real test file, each over the "
          f"{tb.DEFAULT_BUDGET_S:.0f} s default")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
    print(f"\nALL {len(tests)} TEST-BUDGET TESTS PASSED")
