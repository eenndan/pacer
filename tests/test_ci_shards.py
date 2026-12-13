"""CI'S TEST SHARDS ARE A PARTITION OF THE SUITE, AND THE ONE REQUIRED STATUS NEEDS ALL OF THEM.

Since 2026-12-13 CI runs the `test` task's registrations in N parallel shard jobs
(.github/workflows/ci.yml, tests/_ci_shards.py). A split like that fails quietly: a registration
in no shard is never run and nothing turns red; one in two shards wastes a lane; a shard the
aggregate does not wait for can be red while the required check is green. This holds each, Qt-free
and in about a second (one `ctest --show-only` when a build exists):

  * THE PARTITION: for N in 1..8 and a synthetic suite with costs missing, every registration is in
    exactly one shard, a registration with no cost still lands (at the median), the plan does not
    depend on the order ctest lists the names in, and shard 1 starts with the static checks'
    weight. Then the same over THIS build's real listing, for N = the workflow's N (under CTest
    always; by hand only when a build exists). Over 15 % of it without a cost WARNS, never fails.
  * THE SELECTION is the `test` task's own: its ctest flags are read off pyproject.toml, never typed
    twice, and a flag the reader does not know is an error (it might change the selection).
  * THE RECORDS: a shard whose ctest run missed or added a name fails its own job, and the
    aggregate fails on a missing shard, a name in two shards, a different listing, or counts that
    do not sum to the listing's total.
  * THE WORKFLOW: the matrix list is 1..N; every shard plans with its own k and the job total, runs
    `pixi run test` over that list and records it; the required check (the ruleset's exact name)
    runs `if: always()`, needs every job but the weekly `next-runner`, accepts `long` skipped only
    on a pull request, and verifies the records.

Each workflow rule is shown to bite on a planted copy of ci.yml.

Run: python tests/test_ci_shards.py
"""
import json
import os
import random
import re
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import _ci_shards as cs  # noqa: E402

#: The ruleset requires the aggregate by this exact name (a repository setting, not code).
REQUIRED_CHECK = "build + test + lint (macos-14 / arm64)"


def _synthetic(n_names=60, seed=7):
    rnd = random.Random(seed)
    names = [f"test_{i:03d}" for i in range(n_names)] + ["soak.x", "slow.y", "footage.z"]
    costs = {n: round(rnd.uniform(0.5, 120.0), 2) for n in names[::2]}   # half have no cost
    return names, costs


def test_the_plan_is_a_partition_for_every_n():
    names, costs = _synthetic()
    for n in range(1, 9):
        shards, load = cs.plan(names, costs, n, static=90.0)
        assert len(shards) == n
        assert cs.partition_problems(names, shards) == [], (n, cs.partition_problems(names, shards))
        # the static checks' weight sits on shard 1, and the greedy bound holds
        assert load[0] >= 90.0
        biggest = max(costs.values())
        assert max(load) <= (sum(load)) / n + biggest + 1e-9, (n, load)
        shuffled = names[:]
        random.Random(n).shuffle(shuffled)
        assert cs.plan(shuffled, costs, n, static=90.0) == (shards, load), f"order-dependent at {n}"
    # the checker itself bites: a dropped name, a doubled one, a stranger
    shards, _ = cs.plan(names, costs, 3)
    dropped = [shards[0][1:], shards[1], shards[2]]
    doubled = [shards[0] + [shards[1][0]], shards[1], shards[2]]
    stranger = [shards[0] + ["test_ghost"], shards[1], shards[2]]
    assert any("in no shard" in p for p in cs.partition_problems(names, dropped))
    assert any("and shard" in p for p in cs.partition_problems(names, doubled))
    assert any("not in the suite" in p for p in cs.partition_problems(names, stranger))
    print("ok the plan is a partition for N = 1..8, order-free, static weight on shard 1")


def test_a_registration_without_a_cost_still_lands():
    names, costs = _synthetic()
    new = "test_added_yesterday"
    assert new not in costs
    shards, _ = cs.plan(names + [new], costs, 5)
    assert sum(s.count(new) for s in shards) == 1, shards
    assert new in cs.missing_costs(names + [new], costs)
    # with no costs at all, every name is weighted 1 and still lands
    shards, load = cs.plan(names, {}, 4)
    assert cs.partition_problems(names, shards) == [] and max(load) - min(load) <= 1, load
    print("ok a registration with no cost lands in exactly one shard (the median stands in)")


def test_the_selection_is_the_test_task_s_own():
    argv = cs.task_argv()
    sel = cs.selection_args(argv)
    assert sel == ["-LE", "bundled"], f"the `test` task's selection is now {sel}: if deliberate, " \
        "update this pin (the shards follow it by themselves)"
    # it FOLLOWS the task: a planted exclusion shows up, in either spelling
    assert cs.selection_args(argv + ["-E", "test_x"]) == ["-LE", "bundled", "-E", "test_x"]
    assert cs.selection_args(argv + ["--label-exclude=slow"])[-2:] == ["--label-exclude", "slow"]
    # a flag it does not know is an error, not a guess
    for unknown in (["--repeat", "until-pass:2"], ["-U"], ["-I", "1,5"]):
        try:
            cs.selection_args(argv + unknown)
        except ValueError:
            continue
        raise AssertionError(f"{unknown} was accepted without a ruling on the selection")
    print(f"ok the shards split the `test` task's own selection ({' '.join(sel)})")


def test_the_cost_file_reads_and_rejects_a_typo():
    costs, static = cs.read_costs()
    assert len(costs) >= 100 and static > 0, (len(costs), static)
    with tempfile.TemporaryDirectory() as d:
        for bad in ("12.5test_x\n", "12.5 test_x\n12.5 test_x\n", "@static\n", "abc test_x\n"):
            path = os.path.join(d, "c.txt")
            with open(path, "w", encoding="utf-8") as f:
                f.write(bad)
            try:
                cs.read_costs(path)
            except ValueError:
                continue
            raise AssertionError(f"read {bad!r} without complaint")
        # a refresh from a log keeps @static and reads only the shard jobs' lines
        log = ("test shard 2\tTest\t2026-12-13T08:00:00Z  3/40 Test  #7: test_a ......   "
               "Passed   12.34 sec\n"
               "test shard 1\tTest\t2026-12-13T08:00:00Z  1/40 Test #31: soak.s ...***Skipped"
               "   0.51 sec\n"
               "soak + slow tiers\tT\t2026-12-13T08:00:00Z  1/7 Test #31: soak.s ......   "
               "Passed  359.00 sec\n")
        got = cs.costs_from_log(log)
        assert got == {"test_a": 12.34, "soak.s": 0.51}, got
        path = os.path.join(d, "costs.txt")
        cs.write_costs(got, 75.0, path)
        assert cs.read_costs(path) == (got, 75.0)
    print(f"ok the cost file reads ({len(costs)} registrations, @static {static:g}) and refuses "
          "a malformed line")


def _junit(names, skipped=()):
    cases = "".join(
        f'<testcase name="{n}" classname="{n}" time="1" status="{"notrun" if n in skipped else "run"}">'
        + ('<skipped message="SKIP_RETURN_CODE=77"/>' if n in skipped else "") + "</testcase>"
        for n in names)
    return f'<?xml version="1.0"?><testsuite tests="{len(names)}">{cases}</testsuite>'


def test_a_shard_that_did_not_run_its_plan_fails():
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, "j.xml")
        with open(path, "w", encoding="utf-8") as f:
            f.write(_junit(["test_a", "soak.s"], skipped=("soak.s",)))
        ran, skipped = cs.junit_results(path)
    assert (ran, skipped) == (["test_a", "soak.s"], ["soak.s"]), (ran, skipped)
    rec = {"names": ["test_a", "soak.s"]}
    assert cs.record_problems(rec, ran) == []
    assert cs.record_problems({"names": ["test_a", "soak.s", "test_b"]}, ran) == [
        "planned but not run: test_b"]
    assert cs.record_problems({"names": ["test_a"]}, ran) == ["run but not planned: soak.s"]
    print("ok a shard whose ctest run missed or added a registration fails its own job")


def _records(names, n):
    shards, _ = cs.plan(names, {}, n)
    return [{"shard": k, "of": n, "names": s, "ran": s, "skipped": [], "total": len(names),
             "digest": cs.digest(names)} for k, s in enumerate(shards, 1)]


def test_the_aggregate_fails_on_anything_but_a_partition():
    names, _ = _synthetic()
    good = _records(names, 5)
    assert cs.verify_problems(good) == []
    missing = good[:-1]
    assert any("expected 1..5" in p for p in cs.verify_problems(missing))
    assert any("ran 5" in p or "listing has" in p for p in cs.verify_problems(missing))
    twice = json.loads(json.dumps(good))
    twice[1]["ran"] = twice[1]["ran"] + [twice[0]["ran"][0]]
    assert any("and shard" in p for p in cs.verify_problems(twice))
    other = json.loads(json.dumps(good))
    other[2]["total"] += 1
    assert any("different suites" in p for p in cs.verify_problems(other))
    unrun = json.loads(json.dumps(good))
    del unrun[3]["ran"]
    assert any("no record of its run" in p for p in cs.verify_problems(unrun))
    assert cs.verify_problems([]) == ["no shard records at all"]
    # the CLI end to end, as the aggregate job runs it
    with tempfile.TemporaryDirectory() as d:
        for r in good:
            with open(os.path.join(d, f"shard-{r['shard']}.json"), "w", encoding="utf-8") as f:
                json.dump(r, f)
        assert cs.main(["verify", d]) == 0
        os.remove(os.path.join(d, "shard-3.json"))
        assert cs.main(["verify", d]) == 1
    print("ok the aggregate fails on a missing shard, a doubled name, a different listing, an "
          "unrecorded run")


# ------------------------------------------------------------------------------ the workflow
def _shard_n(text: str) -> list[int]:
    m = re.search(r"^        shard: \[([0-9, ]+)\]\s*$", text, re.M)
    return [int(x) for x in m.group(1).split(",")] if m else []


def workflow_problems(text: str) -> list[str]:
    """What is wrong with ci.yml's shards-and-aggregate shape."""
    jobs = cs.ci_jobs(text)
    problems = []
    shard = jobs.get("shard")
    if shard is None:
        return ["no `shard` job"]
    ks = _shard_n(shard["text"])
    if not ks or ks != list(range(1, len(ks) + 1)):
        problems.append(f"the shard matrix is {ks}, not 1..N")
    if not shard["keys"].get("name", "").startswith(cs.SHARD_JOB_PREFIX):
        problems.append(f"a shard job's name must start {cs.SHARD_JOB_PREFIX!r} (refresh-costs "
                        "reads the jobs by it)")
    runs = [s.get("run", "") for s in shard["steps"]]
    plan = [r for r in runs if "_ci_shards.py plan" in r]
    if not (plan and "--shard ${{ matrix.shard }}/${{ strategy.job-total }}" in plan[0]):
        problems.append("no shard plans its own k of the job total")
    tests = [i for i, r in enumerate(runs) if re.match(r"pixi run test -j\d+ ", r)]
    if len(tests) != 1 or "--tests-from-file" not in runs[tests[0]]:
        problems.append("a shard must run `pixi run test -jN --tests-from-file <its plan>` once")
    elif not any("_ci_shards.py record" in r for r in runs[tests[0] + 1:]):
        problems.append("no shard records its run against its plan after the tests")
    if re.search(r"^\s*PACER_(SOAK|SLOW)\s*:", shard["text"], re.M):
        problems.append("a shard sets PACER_SOAK/PACER_SLOW: the long tiers would run in a shard")
    if not any("upload-artifact" in s.get("uses", "") for s in shard["steps"]):
        problems.append("no shard hands its record to the aggregate")
    agg = [j for j in jobs.values() if j["keys"].get("name") == REQUIRED_CHECK]
    if len(agg) != 1:
        return problems + [f"no single job is named {REQUIRED_CHECK!r}, the required check"]
    agg = agg[0]
    if agg["keys"].get("if") != "always()":
        problems.append("the required check must run `if: always()`, or a red shard skips it")
    needs = set(re.findall(r"[\w-]+", agg["keys"].get("needs", "")))
    others = {jid for jid, j in jobs.items() if j is not agg and jid != "next-runner"}
    if needs != others:
        problems.append(f"the required check needs {sorted(needs)}, not every job "
                        f"{sorted(others)} (next-runner aside)")
    agg_runs = " ".join(s.get("run", "") for s in agg["steps"])
    for jid in sorted(others):
        if f"needs.{jid}.result" not in agg["text"]:
            problems.append(f"the required check never reads needs.{jid}.result")
    if '[ "$SHARD" = success ]' not in agg_runs:
        problems.append("the required check does not demand every shard's success")
    if "_ci_shards.py verify" not in agg_runs:
        problems.append("the required check does not verify the shards' partition")
    return problems


def test_the_workflow_shards_and_one_status_needs_them_all():
    text = cs.ci_text()
    problems = workflow_problems(text)
    assert not problems, "ci.yml:\n  " + "\n  ".join(problems)
    # each rule bites on a planted copy
    plants = {
        "drop a shard from needs": ("needs: [shard, long]", "needs: [long]"),
        "a gap in the matrix": ("shard: [1, 2, 3, 4, 5]", "shard: [1, 2, 4, 5]"),
        "the aggregate only on success": ("    if: always()\n    needs:", "    needs:"),
        "no partition check": ("python3 tests/_ci_shards.py verify shards", "true"),
        "a fixed shard count": ("/${{ strategy.job-total }}", "/5"),
        "no record step": ("tests/_ci_shards.py record", "tests/_ci_shards.py recrd"),
        "the whole suite in a shard": ('--tests-from-file "$RUNNER_TEMP/shard.txt" ', ""),
    }
    for what, (old, new) in plants.items():
        assert old in text, f"the plant {what!r} no longer applies: {old!r} is not in ci.yml"
        assert workflow_problems(text.replace(old, new, 1)), f"ci.yml with {what} passed"
    print(f"ok ci.yml: {len(_shard_n(cs.ci_jobs(text)['shard']['text']))} shards, one required "
          f"status that needs them all ({len(plants)} plants each caught)")


def test_the_real_suite_is_partitioned():
    """Over THIS build's listing, at the workflow's N: under CTest always (PACER_CTEST_DIR), by
    hand only when a build exists, because a worktree with nothing built has nothing to list."""
    ctest, build = cs._ctest_and_build(None, None)
    if not os.environ.get("PACER_CTEST_DIR") and not os.path.isfile(
            os.path.join(build, "CTestTestfile.cmake")):
        print(f"SKIPPED the real listing: no build at {build} (CTest runs it)")
        return
    names = cs.list_registrations(ctest, build)
    assert len(names) >= 100, f"only {len(names)} registrations listed — the listing is broken"
    n = len(_shard_n(cs.ci_jobs(cs.ci_text())["shard"]["text"]))
    costs, static = cs.read_costs()
    for k in sorted({1, 3, n, n + 2}):
        shards, _ = cs.plan(names, costs, k, static)
        assert cs.partition_problems(names, shards) == [], cs.partition_problems(names, shards)
    missing = cs.missing_costs(names, costs)
    if len(missing) > cs.MISSING_COST_WARN * len(names):
        print(f"WARNING: {len(missing)} of {len(names)} registrations have no CI cost in "
              f"tests/ci_costs.txt — refresh it (its header says how): {missing[:10]}")
    print(f"ok the real suite ({len(names)} registrations, {len(missing)} without a cost) is a "
          f"partition at N = 1, 3, {n}, {n + 2}")


if __name__ == "__main__":
    test_the_plan_is_a_partition_for_every_n()
    test_a_registration_without_a_cost_still_lands()
    test_the_selection_is_the_test_task_s_own()
    test_the_cost_file_reads_and_rejects_a_typo()
    test_a_shard_that_did_not_run_its_plan_fails()
    test_the_aggregate_fails_on_anything_but_a_partition()
    test_the_workflow_shards_and_one_status_needs_them_all()
    test_the_real_suite_is_partitioned()
    print("\nOK: the shards are a partition of the suite, and the one required status needs them all")
