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
  * THE COSTS: a refresh writes each registration's MEDIAN over several CI runs' logs; the same
    costs seed each shard's ctest cost data, and the env's ctest (under CTest) is shown to START
    the seeded longest test first on a fresh build dir, where unseeded it started last.
  * THE SELECTION is the `test` task's own: its ctest flags are read off pyproject.toml, never typed
    twice, and a flag the reader does not know is an error (it might change the selection).
  * THE RECORDS: a shard whose ctest run missed or added a name, or had a test fail or not run
    (any not-run but a skip the test asked for), fails its own job AND records `ok: false`. The
    records check proves NAMES: it re-checks each record against its own plan, refuses a record
    not ok, and compares the union of what ran with the shared listing's digest; so a missing or
    duplicated record, a different listing, a swapped name with the same count all fail.
  * THE VERDICT: the required check's whole decision is one function, `verdict_problems`, tested
    over all 64 (event, shard result, long result) rows: it passes only when every shard
    succeeded and `long` succeeded, or was skipped on a pull request and only there, and the
    records prove the partition.
  * THE WORKFLOW: the matrix list is 1..N and every `matrix.shard == K` names a K in it; every shard
    plans with its own k and the job total and seeds ctest's start order, runs `pixi run test`
    over that list, records it, and uploads the record as its LAST step (a red step before it
    uploads nothing); no job and no step has `continue-on-error` but the two allow-listed warnings; the required check (the
    ruleset's exact name) runs `if: always()`, needs every job but the weekly `next-runner`, and
    its only `run:` is the verdict over GitHub's own three values.
  * THE CACHES: only a push to main saves one; the compiler cache (ccache) and the recordings are
    keyed on pixi.lock in their keys and restore prefixes; the compiler cache is restored before
    the build starts and saved after it, by shard 1 alone.
  * THE BACKGROUND STEPS (tests/_ci_bg.sh): the submodule fetch and the build run under the setup
    steps that do not need them. Each is started once and joined, unconditionally, by a later step
    of its job before anything reads what it makes, with only `uses:` steps and ccache's global
    install between; the submodules before the build, the build before the plan; never under
    `continue-on-error` or a `shell:` of its own, and nothing but `&&` after a join. The script
    itself: its start returns with the command still running, its join exits with the command's
    own code and output, and a double start, an unknown join, a kill, a missed deadline and a
    deadline that is not whole seconds each fail.

Each workflow rule is shown to bite on a planted copy of ci.yml.

Run: python tests/test_ci_shards.py
"""
import contextlib
import io
import json
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import unittest.mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import _ask_again as ag  # noqa: E402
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


def _shard_log(job, timings, stamp="2026-12-13T08:00:00Z"):
    """A `gh run view --log` dump: `timings` maps a name to seconds, or to (seconds, outcome) with
    ctest's own outcome text (`***Skipped`, `***Failed`, `***Timeout`)."""
    out = []
    for i, (n, t) in enumerate(timings.items(), 1):
        secs, outcome = t if isinstance(t, tuple) else (t, "Passed")
        out.append(f"{job}\tTest\t{stamp}  {i}/99 Test #{i}: {n} ......{outcome}   {secs:.2f} sec\n")
    return "".join(out)


def test_a_refresh_takes_each_registration_s_median_over_several_runs():
    filler = {f"test_f{i:02d}": 1.0 for i in range(cs.MIN_TIMED)}
    runs = [{"test_a": 10.0, "test_b": 40.0, "test_gone": 7.0, "soak.s": (0.5, "***Skipped"),
             "test_c": (60.0, "***Timeout"), "test_vt": (0.3, "***Skipped")},
            {"test_a": 30.0, "test_b": 44.0, "soak.s": (0.7, "***Skipped"), "test_c": 20.0,
             "test_vt": 9.0},
            {"test_a": 12.0, "test_b": 90.0, "soak.s": (0.6, "***Skipped"),
             "test_c": (35.0, "***Failed"), "test_vt": 11.0, "test_new": 5.0}]
    stamps = ("2026-12-13T08:00:00Z", "2026-12-13T09:00:00Z", "2026-12-13T10:00:00Z")
    logs = [_shard_log(f"test shard {k}", {**filler, **r}, stamps[k - 1])
            for k, r in enumerate(runs, 1)]
    got = cs.costs_from_logs(logs)
    # one run's 30 s or 90 s draw does not become the plan
    assert (got["test_a"], got["test_b"]) == (12.0, 44.0), got
    # a timeout's or a failure's seconds are not the test's; a skip counts only for a test that
    # never passed (the soak in a shard), not for one that passed elsewhere
    assert (got["test_c"], got["soak.s"], got["test_vt"]) == (20.0, 0.6, 10.0), got
    # a name the NEWEST run no longer has (a rename) is dropped, whatever order the logs come in;
    # a new one keeps its one time
    assert "test_gone" not in got and got["test_new"] == 5.0, got
    assert cs.costs_from_logs(logs[::-1]) == got
    # an EVEN count takes the mean of the middle two, not the lower (statistics.median_low)
    assert cs.costs_from_logs(logs[1:])["test_a"] == 21.0, cs.costs_from_logs(logs[1:])
    with tempfile.TemporaryDirectory() as d:
        paths = []
        for k, text in enumerate(logs + [_shard_log("test shard 1", {"test_a": 1.0})]):
            paths.append(os.path.join(d, f"ci-{k}.log"))
            with open(paths[-1], "w", encoding="utf-8") as f:
                f.write(text)
        out = os.path.join(d, "costs.txt")
        cs.write_costs({"test_a": 99.0}, 65.0, out)
        with contextlib.redirect_stdout(io.StringIO()):
            assert cs.main(["refresh-costs", *paths[:3], "--costs", out]) == 0
        costs, static = cs.read_costs(out)
        assert costs == got and static == 65.0, costs
        # a log that is not a shard run's (one timed line) refuses the whole refresh
        with contextlib.redirect_stderr(io.StringIO()):
            assert cs.main(["refresh-costs", *paths, "--costs", out]) == 1
        assert cs.read_costs(out)[0] == costs
    print("ok a refresh writes each registration's median over the runs (no failed, timed-out or "
          "renamed samples; skips only for a test that never passed) and refuses a stray log")


def test_the_real_decode_suites_are_spread_across_shards():
    """`SPREAD` suites go first, at most ceil(len / N) to a shard, even where the plain bin-pack
    would stack them: here shard 1's static preload sends LPT's third pick back to a shard that
    already holds one."""
    spread = list(cs.SPREAD)
    for name in spread:
        assert os.path.isfile(os.path.join(HERE, f"{name}.py")), \
            f"SPREAD names {name}, which is no tests/{name}.py: rename or remove it"
    names = spread + [f"test_{i:02d}" for i in range(20)]
    costs = {**{x: 30.0 for x in spread}, **{f"test_{i:02d}": 2.0 for i in range(20)}}
    for n, static in ((3, 100.0), (5, 0.0), (5, 65.0), (2, 0.0), (1, 0.0)):
        shards, load = cs.plan(names, costs, n, static)
        assert cs.partition_problems(names, shards) == [], (n, shards)
        held = [sum(x in cs.SPREAD for x in s) for s in shards]
        assert max(held) == -(-len(spread) // n), (n, static, held)
        assert abs(sum(load) - static - sum(costs.values())) < 1e-6
    # the plain bin-pack (the rule switched off) does stack two of them on that first case
    saved = cs.SPREAD
    cs.SPREAD = ()
    try:
        shards, _ = cs.plan(names, costs, 3, 100.0)
    finally:
        cs.SPREAD = saved
    assert max(sum(x in saved for x in s) for s in shards) == 2, shards
    print(f"ok the real-decode suites ({', '.join(spread)}) land at most one to a shard")


def cost_property_problems(text: str) -> list[str]:
    """A COST property overrides the seeded (CI) or recorded (local) cost data, so ctest would rank
    that test by a hand-typed number: only registrations off the pull-request path may carry one
    (footage, soak, slow)."""
    problems = []
    for m in re.finditer(r"set_tests_properties\(([^)]*)\)", text):
        block = m.group(1)
        if re.search(r"\bCOST\b", block):
            label = re.search(r"\bLABELS\s+(\S+)", block)
            if not label or label.group(1) not in ("footage", "soak", "slow"):
                problems.append("a COST on a pull-request registration: "
                                + " ".join(block.split())[:90])
    return problems


def test_only_off_path_registrations_carry_a_cost():
    with open(os.path.join(HERE, "CMakeLists.txt"), encoding="utf-8") as f:
        text = f.read()
    assert not cost_property_problems(text), cost_property_problems(text)
    assert len(re.findall(r"^\s+COST \d+$", text, re.M)) == 3
    plants = {
        "the bundles' COST back": ("TIMEOUT 120\n",
                                   "TIMEOUT 120\n                             COST 10\n"),
        "a COST table back": ("endforeach()\n", "endforeach()\nset_tests_properties(test_stats "
                              "PROPERTIES COST 16)\n"),
    }
    for what, (old, new) in plants.items():
        assert old in text, f"the plant {what!r} no longer applies"
        assert cost_property_problems(text.replace(old, new, 1)), f"CMakeLists.txt with {what} passed"
    print("ok only the footage, soak and slow registrations carry a COST (2 plants caught)")


def _fake_ctest_dir(d, order_file):
    """A build dir ctest can run without cmake: a hand-written CTestTestfile.cmake. a..f register
    in that order; b has a COST property; f runs short, e long, so the third start is
    deterministic (f's lane frees first)."""
    sleep = {"a": 0.05, "b": 0.1, "c": 0.05, "d": 0.05, "e": 0.6, "f": 0.1}
    lines = [f'add_test({t} "/bin/sh" "-c" "echo {t} >> {order_file}; sleep {s}")\n'
             for t, s in sleep.items()]
    lines.append("set_tests_properties(b PROPERTIES COST 5)\n")
    with open(os.path.join(d, "CTestTestfile.cmake"), "w", encoding="utf-8") as f:
        f.writelines(lines)


def test_ctest_starts_a_shard_s_longest_tests_first():
    """The seed is ctest's own cost-data file, and ctest (the env's, under CTest) honours it: on a
    fresh build dir the test with the biggest seeded cost, registered LAST, starts among the first,
    where unseeded it started after the others."""
    costs = {"test_long": 60.0, "test_short": 2.0, "test_mid": 20.0}
    text = cs.ctest_cost_data(["test_short", "test_long", "test_new"], costs)
    assert text == "test_long 1 60.00\ntest_new 1 20.00\ntest_short 1 2.00\n---\n", text
    with tempfile.TemporaryDirectory() as d:
        path = cs.seed_ctest_order(d, ["test_long"], costs)
        assert path == os.path.join(d, cs.CTEST_COST_DATA) and os.path.isfile(path)
        # a build's own measurements are never overwritten
        with open(path, "w", encoding="utf-8") as f:
            f.write("test_long 7 55.5\n---\n")
        assert cs.seed_ctest_order(d, ["test_long"], costs) is None
        with open(path, encoding="utf-8") as f:
            assert f.read() == "test_long 7 55.5\n---\n"
        # `plan --seed-ctest-order` seeds exactly its own shard's names
        listing = cs.list_registrations
        cs.list_registrations = lambda *a, **k: ["test_long", "test_mid", "test_short"]
        try:
            fresh = os.path.join(d, "fresh")
            with contextlib.redirect_stdout(io.StringIO()):
                assert cs.main(["plan", "--shard", "2/2", "--build-dir", fresh,
                                "--out", os.path.join(d, "s.txt"), "--seed-ctest-order"]) == 0
            # a seed that left no file behind fails the plan step loudly, not silently unordered
            seed, cs.seed_ctest_order = cs.seed_ctest_order, lambda *a: None
            try:
                with contextlib.redirect_stdout(io.StringIO()), \
                        contextlib.redirect_stderr(io.StringIO()):
                    assert cs.main(["plan", "--shard", "1/2", "--build-dir",
                                    os.path.join(d, "unseeded"), "--seed-ctest-order"]) == 1
            finally:
                cs.seed_ctest_order = seed
        finally:
            cs.list_registrations = listing
        with open(os.path.join(d, "s.txt"), encoding="utf-8") as f:
            mine = f.read().split()
        with open(os.path.join(fresh, cs.CTEST_COST_DATA), encoding="utf-8") as f:
            assert [ln.split()[0] for ln in f.read().splitlines()[:-1]] == sorted(mine), mine
    ctest = os.environ.get("PACER_CTEST_COMMAND") or shutil.which("ctest")
    if not ctest:
        print("ok the seed is ctest's cost-data format (SKIPPED ctest's own order: no ctest)")
        return

    def started(seed):
        with tempfile.TemporaryDirectory() as d:
            order = os.path.join(d, "order.txt")
            _fake_ctest_dir(d, order)
            if seed:
                cs.seed_ctest_order(d, list("abcdef"), seed)
            subprocess.run([ctest, "--test-dir", d, "-j2"], capture_output=True, timeout=60,
                           check=True)
            with open(order, encoding="utf-8") as f:
                return f.read().split()
    plain = started(None)
    assert plain[0] in "ab" and "f" not in plain[:3], plain
    # seeded: f and e first (b's seed is ignored: its COST property wins), then b
    seeded = started({"f": 9.0, "e": 8.0, "b": 100.0, "a": 1.0, "c": 1.0, "d": 1.0})
    assert set(seeded[:2]) == {"e", "f"} and seeded[2] == "b", seeded
    print(f"ok ctest starts the seeded longest first ({' '.join(plain)} -> {' '.join(seeded)})")


def _junit(names, skipped=(), failed=(), lost=()):
    def case(n):
        if n in skipped:
            return f'<testcase name="{n}" status="notrun"><skipped message="SKIP_RETURN_CODE=77"/>'
        if n in failed:
            return f'<testcase name="{n}" status="fail"><failure message="Failed"/>'
        if n in lost:
            return (f'<testcase name="{n}" status="notrun">'
                    '<skipped message="Unable to find executable"/>')
        return f'<testcase name="{n}" status="run">'
    cases = "".join(case(n) + "</testcase>" for n in names)
    return f'<?xml version="1.0"?><testsuite tests="{len(names)}">{cases}</testsuite>'


def _record_cli(d, planned, junit_xml):
    """`plan`'s record of `planned`, then `record` over a junit file, as a shard runs them."""
    rec_path, junit = os.path.join(d, "rec.json"), os.path.join(d, "j.xml")
    with open(rec_path, "w", encoding="utf-8") as f:
        json.dump({"shard": 1, "of": 1, "names": planned, "total": len(planned),
                   "digest": cs.digest(planned)}, f)
    with open(junit, "w", encoding="utf-8") as f:
        f.write(junit_xml)
    rc = cs.main(["record", "--json", rec_path, "--junit", junit])
    with open(rec_path, encoding="utf-8") as f:
        return rc, json.load(f)


def test_a_shard_that_did_not_run_its_plan_cleanly_fails():
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, "j.xml")
        with open(path, "w", encoding="utf-8") as f:
            f.write(_junit(["test_a", "soak.s", "test_f", "test_l"], skipped=("soak.s",),
                           failed=("test_f",), lost=("test_l",)))
        ran, skipped, bad = cs.junit_results(path)
        assert ran == ["test_a", "soak.s", "test_f", "test_l"] and skipped == ["soak.s"], ran
        # a FAILED test and one ctest did not run (not a skip it asked for) are both bad
        assert [b.split()[0] for b in bad] == ["test_f", "test_l"], bad
        rec = {"names": ["test_a", "soak.s"]}
        assert cs.record_problems(rec, ["test_a", "soak.s"]) == []
        assert cs.record_problems({"names": ["test_a", "soak.s", "test_b"]},
                                  ["test_a", "soak.s"]) == ["planned but not run: test_b"]
        assert cs.record_problems(rec, ["test_a", "soak.s", "test_x"]) == [
            "run but not planned: test_x"]
        assert cs.record_problems(rec, ["test_a", "soak.s"], ["test_a (fail: failed)"]) == [
            "failed or not run: test_a (fail: failed)"]
        # the CLI never leaves a record verify would take when it fails: it writes ok: false
        rc, out = _record_cli(d, ["test_a", "soak.s"], _junit(["test_a", "soak.s"],
                                                              skipped=("soak.s",)))
        assert rc == 0 and out["ok"] is True and out["skipped"] == ["soak.s"], out
        for what, xml in (("missing", _junit(["test_a"])),
                          ("extra", _junit(["test_a", "soak.s", "test_x"])),
                          ("failed", _junit(["test_a", "soak.s"], failed=("test_a",))),
                          ("lost", _junit(["test_a", "soak.s"], lost=("soak.s",)))):
            rc, out = _record_cli(d, ["test_a", "soak.s"], xml)
            assert rc == 1 and out["ok"] is False and out["problems"], (what, out)
            assert cs.verify_problems([out]), f"verify accepted a {what} shard's record"
    print("ok a shard whose run missed, added, failed or lost a registration fails, and records "
          "ok: false")


def _records(names, n):
    shards, _ = cs.plan(names, {}, n)
    return [{"shard": k, "of": n, "names": s, "ran": s, "skipped": [], "bad": [], "ok": True,
             "problems": [], "total": len(names), "digest": cs.digest(names)}
            for k, s in enumerate(shards, 1)]


def _copy(records):
    return json.loads(json.dumps(records))


def test_the_records_check_proves_names_not_a_count():
    names, _ = _synthetic()
    good = _records(names, 5)
    assert cs.verify_problems(good) == []
    cases = {}
    r = _copy(good)
    r[0]["ran"] = r[0]["ran"][1:]                                    # a missing name
    cases["missing name"] = (r, "planned but not run")
    r = _copy(good)
    r[1]["ran"] = r[1]["ran"] + ["test_ghost"]                       # an extra name
    cases["extra name"] = (r, "run but not planned")
    r = _copy(good)
    r[2]["bad"], r[2]["ok"] = [r[2]["ran"][0] + " (fail: Failed)"], False
    cases["failed test"] = (r, "failed or not run")
    r = _copy(good)
    r[2]["ok"] = False                                               # its own record said so
    cases["a record marked not ok"] = (r, "recorded a failed run")
    r = _copy(good)
    r[4] = _copy(good)[3]                                            # shard 4 twice, 5 gone
    cases["duplicated record"] = (r, "expected 1..5")
    cases["missing record"] = (good[:-1], "expected 1..5")
    r = _copy(good)
    r[3]["digest"] = "0" * 16
    cases["differing listing digests"] = (r, "different suites")
    r = _copy(good)
    del r[3]["ran"]
    cases["no record of the run"] = (r, "no record of its run")
    # the SAME count, different names, every record self-consistent: only the union digest sees it
    r = _copy(good)
    r[1]["names"] = r[1]["ran"] = r[1]["ran"][1:] + ["test_ghost"]
    cases["same count, a name swapped"] = (r, "distinct registrations")
    r = _copy(good)
    r[1]["names"] = r[1]["ran"] = r[1]["ran"] + [r[0]["ran"][0]]
    cases["a name in two shards"] = (r, "and shard")
    for what, (records, expect) in cases.items():
        got = cs.verify_problems(records)
        assert any(expect in p for p in got), f"{what}: expected {expect!r} in {got}"
    assert cs.verify_problems([]) == ["no shard records at all"]
    print(f"ok the records check proves the names ({len(cases)} broken record sets each caught)")


def _expected_pass(event, shard, long):
    return shard == "success" and (long == "success"
                                   or (long == "skipped" and event == "pull_request"))


def test_the_verdict_truth_table():
    """All 64 (event, shard result, long result) rows with clean records, and each row with a
    missing record: only a shard success with a long success — or a long skip on a pull request —
    passes, and never without a partition."""
    names, _ = _synthetic()
    good = _records(names, 5)
    rows = 0
    for event in cs.EVENTS:
        for shard in cs.RESULTS:
            for long in cs.RESULTS:
                got = cs.verdict_problems(event, shard, long, good)
                assert (got == []) == _expected_pass(event, shard, long), (event, shard, long, got)
                assert cs.verdict_problems(event, shard, long, good[:-1]), (event, shard, long)
                assert cs.verdict_problems(event, shard, long, None), (event, shard, long)
                rows += 1
    assert rows == 64
    # the CLI end to end, as the required check runs it
    with tempfile.TemporaryDirectory() as d:
        for r in good:
            with open(os.path.join(d, f"shard-{r['shard']}.json"), "w", encoding="utf-8") as f:
                json.dump(r, f)
        args = ["verdict", "--event", "pull_request", "--shard-result", "success",
                "--long-result", "skipped", d]
        assert cs.main(args) == 0
        assert cs.main([*args[:-2], "success", d]) == 0
        assert cs.main(["verdict", "--event", "push", *args[3:]]) == 1
        assert cs.main([*args[:4], "failure", *args[5:]]) == 1
        os.remove(os.path.join(d, "shard-3.json"))
        assert cs.main(args) == 1
        assert cs.main(["verdict", *args[1:-1], os.path.join(d, "absent")]) == 1
    print(f"ok the verdict: {rows} rows, pass only on shard success and long success (or long "
          "skipped on a PR), never without the records")


def test_plan_without_a_build_says_so():
    with tempfile.TemporaryDirectory() as d:
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            rc = cs.main(["plan", "--shard", "1/5", "--ctest", sys.executable, "--build-dir", d])
        assert rc == 2 and "pixi run build" in err.getvalue(), (rc, err.getvalue())
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            rc = cs.main(["plan", "--shard", "1/5", "--ctest", os.path.join(d, "no-ctest"),
                          "--build-dir", d])
        assert rc == 2 and "no ctest" in err.getvalue(), (rc, err.getvalue())
    print("ok `plan` without a build or a ctest prints one line and exits 2")


# ------------------------------------------------------------------------------ proved before
TREE, OTHER = "a" * 40, "b" * 40


def _of_tree(records, tree=TREE):
    return [dict(r, tree=tree) for r in _copy(records)]


def _good_push(names):
    return {"event": "push", "ref": "refs/heads/main", "tree": TREE,
            "changed": ["web/src/main.ts", "changes/x.md", "studio/session.py"],
            "runs": [{"id": 7, "status": "completed", "conclusion": "success"}],
            "records": _of_tree(_records(names, 2)), "lock": "L",
            "caches": ["ccache-L-1", "synth-1-L-1", "synth-2-L-1", "ccache-M-2"]}


def test_the_shards_are_spared_only_for_a_proof_of_this_very_tree():
    names, _ = _synthetic()
    good = _good_push(names)
    assert cs.not_proved(**good) == ""
    run, recs = good["runs"][0], good["records"]
    red, twice = _copy(recs), _copy(recs)
    red[1].update(ok=False, problems=["failed or not run: test_x"])
    twice[1]["shard"] = 1
    doubt = {
        "a pull request": {"event": "pull_request", "ref": "refs/pull/1/merge"},
        "a tag": {"ref": "refs/tags/v1.0.0"},
        "the weekly run": {"event": "schedule"},
        "a run by hand": {"event": "workflow_dispatch"},
        "another branch": {"ref": "refs/heads/x"},
        "what changed is not known": {"changed": None},
        "GitHub does not answer": {"runs": None, "records": []},
        "no run of that head (a push past the pull requests)": {"runs": [], "records": []},
        "its newest run red, an older one green": {"runs": [dict(run, id=8, conclusion="failure"), run]},
        "its newest run still going": {"runs": [dict(run, status="in_progress", conclusion=None)]},
        "its newest run cancelled": {"runs": [dict(run, conclusion="cancelled")]},
        "the records gone (kept seven days)": {"records": []},
        "one record missing": {"records": recs[:-1]},
        "one shard twice": {"records": twice},
        "one record red": {"records": red},
        "records of another tree": {"records": _of_tree(recs, OTHER)},
        "one record of another tree": {"records": [recs[0], dict(recs[1], tree=OTHER)]},
        "records from before they named their tree": {"records": _records(names, 2)},
        "records that name none": {"records": _of_tree(recs, None)},
        "this tree not known": {"tree": None},
        "main's caches not known": {"caches": None},
        "no compiler cache for this lock": {"caches": ["ccache-M-1", "synth-1-L-1", "synth-2-L-1"]},
        "one shard's recordings not kept": {"caches": ["ccache-L-1", "synth-1-L-1"]},
        "the lock not known": {"lock": ""},
        "neither tree known": {"tree": None, "records": _of_tree(recs, None)},
    }
    for f in ("pixi.lock", "pyproject.toml", "pacer/laps/laps.cpp", "bindings/pacer/CMakeLists.txt",
              "3rdparty/nanobind", "CMakeLists.txt", ".gitmodules", "studio/dev/synth_gopro.py",
              "studio/dev/make_demo.py", "tests/ci_costs.txt",
              "tests/_ci_shards.py", "tests/CMakeLists.txt", ".github/workflows/ci.yml"):
        doubt[f"{f} changed"] = {"changed": ["web/a.ts", f]}
    for what, other in doubt.items():
        assert cs.not_proved(**{**good, **other}), f"the shards were spared for {what}"
    print(f"ok the shards are spared for the same tree with whole and green records, and run in "
          f"{len(doubt)} cases of doubt")


def test_a_verdict_on_another_run_s_records():
    """With a run named: a push alone, shards skipped alone, `long` green alone, and every record of
    this tree. Without one a skipped shard fails as ever (the truth table)."""
    names, _ = _synthetic()
    good = _of_tree(_records(names, 2))
    for event in cs.EVENTS:
        for shard in cs.RESULTS:
            for long in cs.RESULTS:
                want = (event, shard, long) == ("push", "skipped", "success")
                got = cs.verdict_problems(event, shard, long, good, "7", TREE)
                assert (got == []) == want, (event, shard, long, got)
    ask = ("push", "skipped", "success")
    assert cs.verdict_problems(*ask, good, "", TREE), "skipped shards passed with no run named"
    for what, records, tree in (("none", None, TREE), ("one missing", good[:-1], TREE),
                                ("another tree", good, OTHER), ("an unknown tree", good, None),
                                ("no tree named", _records(names, 2), TREE)):
        assert cs.verdict_problems(*ask, records, "7", tree), f"records: {what}: passed"
    print("ok another run's records pass on a push alone, whole, green and of this tree")


def test_proved_end_to_end_in_a_repository_of_its_own():
    """The step as main runs it: a merge in a real repository, `gh` a stand-in that hands out the
    records. The run's id reaches GITHUB_OUTPUT and its address the summary; and with anything wrong
    it still exits 0, names no run and says why."""
    names, _ = _synthetic()
    with tempfile.TemporaryDirectory() as d:
        repo, bin_, store = (os.path.join(d, x) for x in ("repo", "bin", "store"))
        for x in (repo, bin_, store):
            os.makedirs(x)

        def git(*a):
            return subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.test",
                                   "-c", "commit.gpgsign=false", *a], cwd=repo, check=True,
                                  capture_output=True, text=True).stdout.strip()
        git("init", "-q", "-b", "main")
        git("commit", "-q", "--allow-empty", "-m", "one")
        git("checkout", "-q", "-b", "side")
        with open(os.path.join(repo, "web.txt"), "w", encoding="utf-8") as f:
            f.write("x")
        git("add", "."), git("commit", "-q", "-m", "two"), git("checkout", "-q", "main")
        git("merge", "-q", "--no-ff", "-m", "merge", "side")
        tree, head = git("rev-parse", "HEAD^{tree}"), git("rev-parse", "HEAD^2")
        with open(os.path.join(bin_, "gh"), "w", encoding="utf-8") as f:
            f.write(f"""#!{sys.executable}
import json, os, shutil, sys
a, store = sys.argv[1:], {store!r}
if a[0] == "api" and "/actions/caches?" in a[1]:
    print("ccache-L-1", "synth-1-L-1", "synth-2-L-1", sep="\\n")
elif a[0] == "api":
    assert "head_sha={head}" in a[1] and "event=pull_request" in a[1], a
    print(open(os.path.join(store, "runs.json")).read())
else:
    assert a[:3] == ["run", "download", "42"], a
    shutil.copytree(os.path.join(store, "records"), a[a.index("--dir") + 1], dirs_exist_ok=True)
""")
        os.chmod(os.path.join(bin_, "gh"), 0o755)

        def step(records, conclusion="success", raw=None):
            shutil.rmtree(os.path.join(store, "records"), ignore_errors=True)
            for r in records:
                sub = os.path.join(store, "records", f"shard-{r['shard']}")
                os.makedirs(sub)
                with open(os.path.join(sub, f"shard-{r['shard']}.json"), "w", encoding="utf-8") as f:
                    json.dump(r, f)
            with open(os.path.join(store, "runs.json"), "w", encoding="utf-8") as f:
                f.write(raw if raw is not None else json.dumps({"workflow_runs": [
                    {"id": 42, "status": "completed", "conclusion": conclusion}]}))
            out, summary = os.path.join(d, "out"), os.path.join(d, "summary")
            for x in (out, summary):
                open(x, "w", encoding="utf-8").close()
            env = {"PATH": bin_ + os.pathsep + os.environ["PATH"], "GITHUB_OUTPUT": out,
                   "GITHUB_STEP_SUMMARY": summary, "GITHUB_REPOSITORY": "o/r", "LOCK": "L",
                   "GITHUB_SERVER_URL": "https://github.com"}
            with unittest.mock.patch.dict(os.environ, env), unittest.mock.patch.object(cs, "_REPO", repo), \
                    contextlib.redirect_stdout(io.StringIO()):
                assert cs.main(["proved", "--event", "push", "--ref", "refs/heads/main"]) == 0
            with open(out, encoding="utf-8") as f, open(summary, encoding="utf-8") as g:
                return f.read(), g.read()
        good = _of_tree(_records(names, 2), tree)
        out, said = step(good)
        assert out == "run=42\n" and "not run again" in said and tree in said, (out, said)
        assert "https://github.com/o/r/actions/runs/42" in said, said
        for what, args in {"red": (good, "failure"), "none kept": ([],), "one missing": (good[:1],),
                           "another tree": (_of_tree(good, OTHER),), "no answer": (good, "success", "?"),
                           "an odd answer": (good, "success", '{"workflow_runs": [3]}'),
                           "odd records": ([{"shard": 1}],)}.items():
            out, said = step(*args)
            assert out == "run=\n" and "The test shards run" in said, (what, out, said)
        # and the verdict on them, as the required check runs it
        flat = os.path.join(d, "flat")
        os.makedirs(flat)
        for r in good:
            with open(os.path.join(flat, f"{r['shard']}.json"), "w", encoding="utf-8") as f:
                json.dump(r, f)
        with unittest.mock.patch.object(cs, "_REPO", repo), contextlib.redirect_stdout(io.StringIO()) as o:
            args = ["verdict", "--event", "push", "--shard-result", "skipped", "--long-result", "success"]
            assert cs.main([*args, "--proved-by", "42", flat]) == 0
            assert "Not run again here" in o.getvalue() and "/actions/runs/42" in o.getvalue()
            assert cs.main([*args, "--proved-by", "", flat]) == 1
    print("ok `proved` in a repository of its own: the run named and linked, or none and why")


# ------------------------------------------------------------------------------ the workflow
def _shard_n(text: str) -> list[int]:
    m = re.search(r"^        shard: \[([0-9, ]+)\]\s*$", text, re.M)
    return [int(x) for x in m.group(1).split(",")] if m else []


#: The only steps allowed `continue-on-error`: (job, step name). Both are reachability or freshness
#: warnings, not gates; anything else could let a red step leave a path to green.
CONTINUE_ON_ERROR_OK = {("shard", "Demo asset reachable (non-blocking)"),
                        ("long", "Lock freshness (weekly schedule / manual, non-blocking)")}
#: The required check's one deciding step, character for character.
VERDICT_RUN = ('python3 tests/_ci_shards.py verdict --event "${{ github.event_name }}" '
               '--shard-result "${{ needs.shard.result }}" '
               '--long-result "${{ needs.long.result }}" '
               '--proved-by "${{ needs.proved.outputs.run }}" shards')
#: `proved` runs on a push to main and nowhere else; the shards run unless it named a run, whatever
#: became of it (skipped, failed, cut off): character for character too.
PROVED_IF = "github.event_name == 'push' && github.ref == 'refs/heads/main'"
SHARD_IF = "${{ !cancelled() && needs.proved.outputs.run == '' }}"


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
    for k in re.findall(r"matrix\.shard\s*==\s*'?(\w+)'?", text):
        if not k.isdigit() or int(k) not in ks:
            problems.append(f"a step runs only on `matrix.shard == {k}`, which the matrix {ks} "
                            "lacks: it would never run")
    if not shard["keys"].get("name", "").startswith(cs.SHARD_JOB_PREFIX):
        problems.append(f"a shard job's name must start {cs.SHARD_JOB_PREFIX!r} (refresh-costs "
                        "reads the jobs by it)")
    # continue-on-error: only the allow-listed steps, never on a job (a red job would report
    # success to `needs`), and every occurrence in the file accounted for by a parsed step
    allowed = 0
    for jid, job in jobs.items():
        if "continue-on-error" in job["keys"]:
            problems.append(f"job {jid} has continue-on-error: its failure would read as success")
        for s in job["steps"]:
            if "continue-on-error" in s:
                if (jid, s.get("name", "")) in CONTINUE_ON_ERROR_OK:
                    allowed += 1
                else:
                    problems.append(f"step {s.get('name', '?')!r} of {jid} has continue-on-error")
    found = len(re.findall(r"^\s*-?\s*continue-on-error\s*:", text, re.M))
    if found != allowed and not any("continue-on-error" in p for p in problems):
        problems.append(f"{found} continue-on-error keys in ci.yml, {allowed} on allow-listed steps")
    proved = jobs.get("proved", {"keys": {}, "text": "", "steps": []})
    if proved["keys"].get("if") != PROVED_IF:
        problems.append(f"`proved` must run `if: {PROVED_IF}`: anywhere else the shards run")
    if "      run: ${{ steps.proved.outputs.run }}\n" not in proved["text"] or [
            s.get("id") for s in proved["steps"] if "_ci_shards.py proved " in s.get("run", "")] != ["proved"]:
        problems.append("`proved` must hand on the run that its one tested step names, and no other")
    if shard["keys"].get("if") != SHARD_IF or shard["keys"].get("needs") != "proved":
        problems.append(f"the shards must run `if: {SHARD_IF}` after `proved`: without a run's id, always")
    steps = shard["steps"]
    runs = [s.get("run", "") for s in steps]
    plan = [i for i, r in enumerate(runs) if "_ci_shards.py plan" in r]
    if not (plan and "--shard ${{ matrix.shard }}/${{ strategy.job-total }}" in runs[plan[0]]):
        problems.append("no shard plans its own k of the job total")
    elif "--seed-ctest-order" not in runs[plan[0]]:
        problems.append("the plan step does not seed ctest's start order (--seed-ctest-order): "
                        "a fresh build dir starts most tests in registration order")
    for i in plan[:1]:
        if "||" in runs[i] or ";" in runs[i]:
            problems.append("the plan step's command can swallow its exit code (`||` or `;`): a "
                            "plan or seed that failed would leave the shard on registration order")
    tests = [i for i, r in enumerate(runs) if re.match(r"pixi run test -j\d+ ", r)]
    record = [i for i, r in enumerate(runs) if "_ci_shards.py record" in r]
    if len(tests) != 1 or "--tests-from-file" not in runs[tests[0]]:
        problems.append("a shard must run `pixi run test -jN --tests-from-file <its plan>` once")
    elif not (record and record[0] > tests[0]):
        problems.append("no shard records its run against its plan after the tests")
    for i in plan[:1] + tests[:1] + record[:1]:
        if "if" in steps[i]:
            problems.append(f"step {steps[i].get('name')!r} is conditional: some shard would skip it")
    if re.search(r"^\s*PACER_(SOAK|SLOW)\s*:", shard["text"], re.M):
        problems.append("a shard sets PACER_SOAK/PACER_SLOW: the long tiers would run in a shard")
    # the record leaves the job LAST and unconditionally-after-success: any red step above it
    # (tests, record, smoke, a static check) means no record, so the verdict fails on it
    uploads = [i for i, s in enumerate(steps) if "upload-artifact" in s.get("uses", "")]
    if uploads != [len(steps) - 1]:
        problems.append("the shard's record upload must be its one LAST step, so a red step "
                        "before it uploads nothing")
    elif "if" in steps[-1]:
        problems.append("the record upload is conditional: `if: always()` would upload after a red step")
    agg = [j for j in jobs.values() if j["keys"].get("name") == REQUIRED_CHECK]
    if len(agg) != 1:
        return problems + [f"no single job is named {REQUIRED_CHECK!r}, the required check"]
    agg = agg[0]
    if agg["keys"].get("if") != "always()":
        problems.append("the required check must run `if: always()`, or a red shard skips it")
    needs = set(re.findall(r"[\w-]+", agg["keys"].get("needs", "")))
    others = {jid for jid, j in jobs.items() if j is not agg and jid != "next-runner"}
    if needs != {"proved", "shard", "long"} or needs != others:
        problems.append(f"the required check needs {sorted(needs)}, not every job "
                        f"{sorted(others)} (next-runner aside) = proved + shard + long")
    if "          run-id: ${{ needs.proved.outputs.run || github.run_id }}\n" not in agg["text"]:
        problems.append("the required check must read the records of the run that `proved` named, "
                        "else its own")
    # ONE step decides, and it is the tested verdict over GitHub's own three values
    deciding = [s for s in agg["steps"] if "run" in s]
    if [s["run"] for s in deciding] != [VERDICT_RUN]:
        problems.append("the required check's only `run:` step must be exactly the verdict "
                        f"call:\n    {VERDICT_RUN}")
    for s in agg["steps"]:
        uses = s.get("uses", "")
        if "run" not in s and not uses.startswith(("actions/checkout@", "actions/download-artifact@")):
            problems.append(f"the required check runs {uses or s!r}: nothing but the verdict decides")
        if "if" in s:
            problems.append(f"the required check's step {s.get('name')!r} is conditional")
    return problems


def test_the_workflow_shards_and_one_status_needs_them_all():
    text = cs.ci_text()
    problems = workflow_problems(text)
    assert not problems, "ci.yml:\n  " + "\n  ".join(problems)
    up = "      - name: Hand the record to the aggregate job (LAST)\n"
    smoke = "      - name: E2E smoke (full StudioWindow offscreen on the bundled GoPro sample)\n"
    plants = {
        "drop a shard from needs": ("needs: [proved, shard, long]", "needs: [proved, long]"),
        "a verdict that is not told whose records these are": (
            ' --proved-by "${{ needs.proved.outputs.run }}"', ""),
        "the records of another run than was named": (
            "needs.proved.outputs.run || github.run_id", "github.run_id"),
        "shards skipped on a pull request": (f"(main only)\n    if: {PROVED_IF}\n",
                                              "(main only)\n"),
        "shards skipped when `proved` failed": (SHARD_IF, "${{ needs.proved.outputs.run == '' }}"),
        "shards never run on main": (SHARD_IF, "github.event_name != 'push'"),
        "a run that no test looked at": ("run: ${{ steps.proved.outputs.run }}", "run: '1'"),
        "a gap in the matrix": ("shard: [1, 2]", "shard: [1, 3]"),
        "the aggregate only on success": ("    if: always()\n    needs:", "    needs:"),
        "no verdict": (VERDICT_RUN, "true"),
        "a verdict that ignores long": ('"${{ needs.long.result }}"', "success"),
        "a verdict that ignores the shards": ('"${{ needs.shard.result }}"', "success"),
        "a verdict told it is always a PR": ('"${{ github.event_name }}"', "pull_request"),
        "a second deciding step": ("      - name: Verdict (", "      - run: exit 0\n"
                                   "      - name: Verdict ("),
        "a fixed shard count": ("/${{ strategy.job-total }}", "/5"),
        "no seeded start order": ("job-total }} --seed-ctest-order", "job-total }}"),
        "a plan that cannot fail": ('--json "$RUNNER_TEMP/shard-${{ matrix.shard }}.json"\n',
                                    '--json "$RUNNER_TEMP/shard-${{ matrix.shard }}.json" || true\n'),
        "continue-on-error on the plan step": (
            "      - name: Plan this shard (tests/_ci_shards.py)\n",
            "      - name: Plan this shard (tests/_ci_shards.py)\n        continue-on-error: true\n"),
        "no record step": ("tests/_ci_shards.py record", "tests/_ci_shards.py recrd"),
        "the whole suite in a shard": ('--tests-from-file "$RUNNER_TEMP/shard.txt" ', ""),
        # the reviewer's mutants (M5, M7, M8 were caught already; M2, M9 live in the verdict now)
        "M1 job-level continue-on-error on shard": ("    timeout-minutes: 20\n",
                                                    "    timeout-minutes: 20\n"
                                                    "    continue-on-error: true\n"),
        "M3 continue-on-error on the test step": (
            "      - name: Test (ctest via pixi, this shard's registrations)\n",
            "      - name: Test (ctest via pixi, this shard's registrations)\n"
            "        continue-on-error: true\n"),
        "M4 continue-on-error on smoke": (smoke, smoke + "        continue-on-error: true\n"),
        "M6 continue-on-error on the verdict": ("      - name: Verdict (tests/_ci_shards.py verdict)\n",
                                                "      - name: Verdict (tests/_ci_shards.py verdict)\n"
                                                "        continue-on-error: true\n"),
        "M10 smoke on a shard the matrix lacks": (
            "        if: matrix.shard == 1\n        timeout-minutes: 5\n",
            "        if: matrix.shard == 6\n        timeout-minutes: 5\n"),
        "the upload under always()": (up, up + "        if: always()\n"),
    }
    for what, (old, new) in plants.items():
        assert old in text, f"the plant {what!r} no longer applies: {old!r} is not in ci.yml"
        assert workflow_problems(text.replace(old, new, 1)), f"ci.yml with {what} passed"
    # the upload moved before the smoke: a red smoke would leave an accepted record behind
    i = text.index(up)
    block_end = text.index("\n\n", i)
    upload_block = text[i:block_end].rstrip("\n") + "\n"
    moved = text.replace(upload_block, "", 1).replace(smoke, upload_block + smoke, 1)
    assert moved != text and workflow_problems(moved), "the upload before smoke passed"
    print(f"ok ci.yml: {len(_shard_n(cs.ci_jobs(text)['shard']['text']))} shards, one required "
          f"status whose only decision is the verdict ({len(plants) + 1} plants each caught)")


def synth_cache_problems(text: str) -> list[str]:
    """The shards' synthetic-recording cache (studio/dev/synth_cache.py) must be keyed on pixi.lock
    in its key AND its restore prefix: libx264 or freetype can move in the lock without changing
    anything the entries' own key reads, and a prefix without the lock would restore pictures an
    older library encoded into every later run."""
    lines = re.findall(r"^\s+(key|restore-keys):\s*(synth-.*)$", text, re.M)
    if not any(kind == "restore-keys" for kind, _ in lines) or len(lines) < 3:
        return [f"expected the restore key, its restore prefix and the save key; found {lines}"]
    return [f"{kind}: {value} does not hash pixi.lock" for kind, value in lines
            if "hashFiles('pixi.lock')" not in value]


def test_the_recording_cache_is_keyed_on_the_lock():
    text = cs.ci_text()
    assert not synth_cache_problems(text), synth_cache_problems(text)
    prefix = "restore-keys: synth-${{ matrix.shard }}-${{ hashFiles('pixi.lock') }}-"
    assert prefix in text, "the restore prefix moved: re-point this test's plant"
    planted = text.replace(prefix, "restore-keys: synth-${{ matrix.shard }}-", 1)
    assert synth_cache_problems(planted), "a restore prefix without pixi.lock passed"
    print("ok the shards' recording cache is keyed on pixi.lock in its key and restore prefix")


def cache_problems(text: str) -> list[str]:
    """Every cache the shards keep: only a push to main SAVES one (a pull request restores main's
    newest: its own would serve only its later pushes and spend the repository's quota), and the
    compiler cache is keyed on pixi.lock in its key and restore prefix like the recordings, is
    restored BEFORE the build and saved AFTER it (a save before the build would store nothing new,
    a restore after it would warm nothing), from one shard."""
    problems = []
    steps = cs.ci_jobs(text)["shard"]["steps"]
    for s in steps:
        if s.get("uses", "").startswith("actions/cache/save@"):
            cond = s.get("if", "")
            if "github.event_name == 'push'" not in cond or "github.ref == 'refs/heads/main'" \
                    not in cond:
                problems.append(f"step {s.get('name')!r} saves a cache outside pushes to main: {cond!r}")
    lines = re.findall(r"^\s+(key|restore-keys):\s*(ccache-.*)$", text, re.M)
    if [k for k, _ in lines] != ["key", "restore-keys", "key"]:
        problems.append(f"expected the compiler cache's key, restore prefix and save key; found {lines}")
    problems += [f"{kind}: {value} does not hash pixi.lock" for kind, value in lines
                 if "hashFiles('pixi.lock')" not in value]
    keys = {v for k, v in lines if k == "key"}
    prefixes = [v for k, v in lines if k == "restore-keys"]
    if len(keys) != 1 or any(not next(iter(keys)).startswith(p) for p in prefixes):
        problems.append(f"the compiler cache's restore and save keys differ: {lines}")
    names = [s.get("name", "") for s in steps]
    restore = [i for i, n in enumerate(names) if n.startswith("Restore the compiler cache")]
    save = [i for i, n in enumerate(names) if n.startswith("Save the compiler cache")]
    build = [i for i, n in enumerate(names) if n.startswith("Build (")]
    # a build started in the background compiles from its START step on: the cache must be there
    started = [i for i, s in enumerate(steps)
               if re.search(r"_ci_bg\.sh start build\b", s.get("run", ""))]
    first = (started or build)[:1]
    if not (len(restore) == len(save) == len(build) == 1 and len(started) <= 1
            and restore[0] < first[0] <= build[0] < save[0]):
        problems.append("the compiler cache must be restored before the one build starts and saved "
                        f"after it ends (restore {restore}, start {started}, build {build}, "
                        f"save {save})")
    elif "matrix.shard == 1" not in steps[save[0]].get("if", ""):
        problems.append("the compiler cache is saved by every shard: one saves (shard 1)")
    return problems


def test_the_caches_are_saved_by_main_only_and_keyed_on_the_lock():
    text = cs.ci_text()
    assert not cache_problems(text), cache_problems(text)
    lock = "${{ hashFiles('pixi.lock') }}"
    main_only = "github.event_name == 'push' && github.ref == 'refs/heads/main'"
    plants = {
        "a compiler-cache key without the lock": (f"key: ccache-{lock}-", "key: ccache-"),
        "a compiler-cache restore prefix without the lock": (f"restore-keys: ccache-{lock}-",
                                                            "restore-keys: ccache-"),
        "the compiler cache saved on pull requests": (
            f"if: {main_only} && matrix.shard == 1", "if: matrix.shard == 1"),
        "the compiler cache saved by every shard": (f"if: {main_only} && matrix.shard == 1",
                                                     f"if: {main_only}"),
        "the recordings saved on pull requests": (f"if: {main_only}\n        uses: actions/cache/save",
                                                  "if: always()\n        uses: actions/cache/save"),
    }
    for what, (old, new) in plants.items():
        assert old in text, f"the plant {what!r} no longer applies: {old!r} is not in ci.yml"
        assert cache_problems(text.replace(old, new, 1)), f"ci.yml with {what} passed"
    # the save moved before the build: it would store an empty cache, every run cold
    jobs_text = text
    i = jobs_text.index("      - name: Save the compiler cache")
    block = jobs_text[i:jobs_text.index("\n\n", i)] + "\n\n"
    moved = jobs_text.replace(block, "", 1).replace("      - name: Build (", block + "      - name: Build (", 1)
    assert moved != text and cache_problems(moved), "a compiler-cache save before the build passed"
    # the restore moved after the background build's START: it would compile with a cold cache
    i = text.index("      - name: Restore the compiler cache")
    block = text[i:text.index("\n\n", i)] + "\n\n"
    after = "      - name: Restore this shard's synthetic recordings"
    late = text.replace(block, "", 1).replace(after, block + after, 1)
    assert late != text and cache_problems(late), "a compiler-cache restore after the start passed"
    print(f"ok every cache is saved by pushes to main only; the compiler cache is keyed on the lock "
          f"and restored before the build starts, saved after it ({len(plants) + 2} plants each "
          "caught)")


#: A step that may run while a background command does: it reads nothing that command writes.
#: setup-pixi and the cache restores (`uses:`), and ccache's install into pixi's GLOBAL env.
_BG_SAFE_RUN = re.compile(r"^(if )?pixi global install\b")


def background_problems(text: str) -> list[str]:
    """tests/_ci_bg.sh's contract in ci.yml, job by job: every background command is started once
    and JOINED by a later step of the same job (a command never joined could fail unseen); neither
    step is conditional (a skipped join would drop a failure); while one runs, the steps between
    its start and its join are only `uses:` steps or ccache's global install, so no `pixi run`,
    git or test step reads a half-fetched submodule or a half-built tree; and the submodules are
    joined before the build starts. In the shard job the build is joined before the plan, and the
    submodule fetch, if the checkout no longer does it, is a background command joined before
    the build."""
    problems = []
    for jid, job in cs.ci_jobs(text).items():
        steps = job["steps"]
        runs = [s.get("run", "") for s in steps]
        starts: dict[str, list[int]] = {}
        joins: dict[str, list[int]] = {}
        for i, r in enumerate(runs):
            for verb, name in re.findall(r"_ci_bg\.sh (start|join) ([\w-]+)", r):
                (starts if verb == "start" else joins).setdefault(name, []).append(i)
            if not re.search(r"_ci_bg\.sh (start|join)", r):
                continue
            what = f"{jid}: step {steps[i].get('name')!r} starts or joins a background command"
            if "if" in steps[i]:
                problems.append(f"{what} conditionally")
            # its failure must fail the step: no continue-on-error, and no `shell:` that could
            # drop the default bash -e the step's lines rely on
            if "continue-on-error" in steps[i]:
                problems.append(f"{what} under continue-on-error")
            if "shell" in steps[i]:
                problems.append(f"{what} under its own `shell:`")
            # a join is the step's last command or followed by `&&`: `||`, `;`, `|` or `&` after
            # it could hide its exit code
            for m in re.finditer(r"_ci_bg\.sh join [\w-]+(?: \d+)?", r):
                if not re.match(r"\s*(&&|$)", r[m.end():]):
                    problems.append(f"{what}, and its join is followed by something but `&&`: "
                                    f"{r[m.end():].strip()[:20]!r}")
        for name in sorted(set(starts) | set(joins)):
            s, j = starts.get(name, []), joins.get(name, [])
            if len(s) != 1 or len(j) != 1:
                problems.append(f"{jid}: background {name!r} started {len(s)}x, joined {len(j)}x "
                                "(once each)")
                continue
            if j[0] <= s[0]:
                problems.append(f"{jid}: background {name!r} is joined before a later step "
                                "starts it")
                continue
            for k in range(s[0] + 1, j[0]):
                if runs[k] and not _BG_SAFE_RUN.match(runs[k]):
                    problems.append(f"{jid}: step {steps[k].get('name')!r} runs while background "
                                    f"{name!r} does, and may read what it writes")
            # in the join's own step, nothing may run before the join
            jr = runs[j[0]]
            if not re.match(r"\s*(bash )?tests/_ci_bg\.sh join " + name + r"\b", jr):
                problems.append(f"{jid}: the step joining {name!r} runs something before the join")
        if jid == "shard":
            plan = [i for i, r in enumerate(runs) if "_ci_shards.py plan" in r]
            if "build" in starts and plan and not joins.get("build", [10**6])[0] < plan[0]:
                problems.append("shard: the build is not joined before the plan")
            if not re.search(r"^\s+submodules:\s*(recursive|true)\s*$", job["text"], re.M):
                fetch = [i for i, r in enumerate(runs)
                         if re.search(r"_ci_bg\.sh start submodules git .*submodule update --init "
                                      r"(.* )?--recursive", r)]
                building = (starts.get("build") or
                            [i for i, r in enumerate(runs) if "pixi run build" in r])[:1]
                if not fetch:
                    problems.append("shard: the checkout fetches no submodules and no background "
                                    "step does (`git submodule update --init --recursive`)")
                elif not building or not joins.get("submodules"):
                    problems.append("shard: the submodules are never joined before a build")
                else:
                    br = runs[building[0]]
                    jsub = joins["submodules"][0]
                    if jsub > building[0] or (jsub == building[0] and (
                            br.find("join submodules") > br.find("start build")
                            or "join submodules" not in br)):
                        problems.append("shard: the build starts before the submodules are joined")
    return problems


def test_background_steps_are_joined_before_anything_reads_them():
    text = cs.ci_text()
    assert not background_problems(text), background_problems(text)
    join_build = "        run: bash tests/_ci_bg.sh join build 600\n"
    start_build = "          bash tests/_ci_bg.sh start build "
    join_sub = "          bash tests/_ci_bg.sh join submodules 300 &&\n"
    plants = {
        "the build never joined": (join_build, "        run: true\n"),
        "the submodules never joined": (join_sub, ""),
        "the build joined conditionally": (
            "      - name: Build (cmake --build via pixi; joined here, started above)\n",
            "      - name: Build (cmake --build via pixi; joined here, started above)\n"
            "        if: matrix.shard == 1\n"),
        "the build started twice": (join_sub, join_sub + start_build + "true\n"),
        "a step reading the tree while the build runs": (
            "      - name: Build (cmake --build via pixi; joined here, started above)\n",
            "      - name: Peek\n        run: pixi run lint\n\n"
            "      - name: Build (cmake --build via pixi; joined here, started above)\n"),
        "no submodule fetch at all": ("run: bash tests/_ci_bg.sh start submodules git",
                                      "run: echo git"),
        "something before the join in its step": (
            join_build, "        run: pixi run lint; bash tests/_ci_bg.sh join build 600\n"),
        # a failed join that would not fail its step
        "`|| true` after a join": (join_build, join_build.replace("600\n", "600 || true\n")),
        "`; true` after a join": (join_build, join_build.replace("600\n", "600; true\n")),
        "a join piped into tail": (join_build, join_build.replace("600\n", "600 | tail -5\n")),
        "the submodules' join without &&": (join_sub, join_sub.replace(" &&\n", "\n")),
        "continue-on-error on a join": (
            "      - name: Build (cmake --build via pixi; joined here, started above)\n",
            "      - name: Build (cmake --build via pixi; joined here, started above)\n"
            "        continue-on-error: true\n"),
        "a `shell:` on the start step": (
            "      - name: Start the build (in the background; joined after the recordings' "
            "restore)\n",
            "      - name: Start the build (in the background; joined after the recordings' "
            "restore)\n        shell: bash {0}\n"),
    }
    for what, (old, new) in plants.items():
        assert old in text, f"the plant {what!r} no longer applies: {old!r} is not in ci.yml"
        planted = text.replace(old, new, 1)
        assert planted != text and background_problems(planted), f"ci.yml with {what} passed"
    # these four rules bite by NAME, not through another rule that happens to fire
    by_rule = {"`|| true` after a join": "followed by something but `&&`",
               "`; true` after a join": "followed by something but `&&`",
               "a join piped into tail": "followed by something but `&&`",
               "the submodules' join without &&": "followed by something but `&&`",
               "continue-on-error on a join": "under continue-on-error",
               "a `shell:` on the start step": "under its own `shell:`"}
    for what, rule in by_rule.items():
        old, new = plants[what]
        got = background_problems(text.replace(old, new, 1))
        assert any(rule in p for p in got), f"{what}: no {rule!r} problem in {got}"
    # the build started BEFORE the submodules' join, in the same step
    i = text.index(start_build)
    start_line = text[i:text.index("\n", i) + 1]
    swapped = text.replace(join_sub + start_line, start_line + join_sub, 1)
    assert swapped != text and background_problems(swapped), "a build before the submodules passed"
    # the checkout fetching them again (the old shape) needs no background fetch
    old_shape = text.replace("          fetch-depth: 2\n", "          submodules: recursive\n"
                             "          fetch-depth: 2\n", 1).replace(
        "run: bash tests/_ci_bg.sh start submodules git", "run: echo git", 1).replace(
        join_sub, "", 1)
    assert not background_problems(old_shape), background_problems(old_shape)
    # the join moved after the plan: the plan would list a build still being written
    i = text.index("      - name: Build (cmake --build via pixi; joined here")
    block = text[i:text.index("\n\n", i)] + "\n\n"
    test = "      - name: Test (ctest via pixi"
    moved = text.replace(block, "", 1).replace(test, block + test, 1)
    assert moved != text and background_problems(moved), "a build joined after the plan passed"
    print(f"ok every background step is joined, unconditionally, before anything reads what it "
          f"makes ({len(plants) + 1} plants each caught)")


_BG = os.path.join(HERE, "_ci_bg.sh")


def _bg(env, *args, timeout=30):
    return subprocess.run(["bash", _BG, *args], env=env, capture_output=True, text=True,
                          timeout=timeout)


def test_a_background_command_fails_its_join_as_it_would_its_own_step():
    """tests/_ci_bg.sh itself, on this machine's bash: the start returns at once with the command
    still running (a held output pipe would block `capture_output` until the command ends, and
    the command here waits for a file only the test creates, so that would time out); the join
    prints the command's output and exits with ITS code; a start twice, a join of nothing, a
    command killed before its exit code, and a join past its deadline each fail."""
    with tempfile.TemporaryDirectory() as d:
        env = dict(os.environ, CI_BG_DIR=os.path.join(d, "bg"))
        go = os.path.join(d, "go")
        wait_go = f'while [ ! -e "{go}" ]; do sleep 0.05; done'
        r = _bg(env, "start", "x", "bash", "-c", f"{wait_go}; echo out; echo err >&2; exit 3",
                timeout=20)
        assert r.returncode == 0 and "started x" in r.stdout, (r.returncode, r.stdout, r.stderr)
        assert not os.path.exists(os.path.join(d, "bg", "x.rc")), "x ended before its go"
        assert _bg(env, "start", "x", "true").returncode == 2, "a second start of x passed"
        assert _bg(env, "join", "never").returncode == 2, "a join of a never-started name passed"
        assert _bg(env, "start", "bad/name", "true").returncode == 2, "a name with / passed"
        open(go, "w").close()
        r = _bg(env, "join", "x")
        assert r.returncode == 3 and "out" in r.stdout and "err" in r.stdout, \
            (r.returncode, r.stdout)
        assert _bg(env, "start", "ok", "true").returncode == 0
        r = _bg(env, "join", "ok")
        assert r.returncode == 0 and "joined ok: exit 0" in r.stdout, (r.returncode, r.stdout)
        # killed before it could write its exit code: the join fails at once, not at its deadline
        go2 = os.path.join(d, "go2")
        _bg(env, "start", "k", "bash", "-c", f'while [ ! -e "{go2}" ]; do sleep 0.05; done')
        with open(os.path.join(d, "bg", "k.pid")) as f:
            os.kill(int(f.read()), 9)
        r = _bg(env, "join", "k", "20", timeout=15)
        assert r.returncode == 1 and "without an exit code" in r.stderr, (r.returncode, r.stderr)
        # past its deadline: 124, with the output so far
        go3 = os.path.join(d, "go3")
        _bg(env, "start", "slow", "bash", "-c",
            f'echo begun; while [ ! -e "{go3}" ]; do sleep 0.05; done')
        r = _bg(env, "join", "slow", "1", timeout=15)
        assert r.returncode == 124 and "begun" in r.stdout, (r.returncode, r.stdout, r.stderr)
        # a deadline that is not whole positive seconds is refused, not read as "no deadline"
        for bad in ("1s", "0", "-5", "1.5", ""):
            r = _bg(env, "join", "slow", bad, timeout=15)
            assert r.returncode == 2 and "deadline" in r.stderr, (bad, r.returncode, r.stderr)
        for f in (go2, go3):
            open(f, "w").close()
        assert _bg(env, "join", "slow").returncode == 0
    print("ok tests/_ci_bg.sh: the start returns at once, the join exits with the command's own "
          "code and output; a double start, an unknown join, a kill and a deadline each fail")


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


# ------------------------------------------------------------------------------ once more for a Mac
#: A run GitHub gave one Mac of two, as its API told it (52535014044, 2026-12-29).
_HOME = {"full_name": "eenndan/pacer"}
_RUN = {"id": 7, "workflow_id": 3, "path": ag.CI, "event": "pull_request",
        "head_branch": "a/b&c", "status": "completed", "conclusion": "failure", "run_attempt": 1, "repository": _HOME, "head_repository": _HOME}
_STEP = {"name": "Test", "conclusion": "success"}


def _job(name, conclusion, steps=1, runner=11):
    return {"name": name, "conclusion": conclusion, "steps": [_STEP] * steps, "runner_id": runner}


_LOST = _job("test shard 1", "cancelled", 0, 0)
_JOBS = [_LOST, _job("test shard 2", "success"), _job("soak + slow tiers", "skipped", 0, None),
         _job(ag.VERDICT, "failure")]


def test_a_mac_is_asked_for_again_only_where_github_gave_none():
    assert ag.why_not(_RUN, _JOBS, 7) == ""
    assert ag.why_not({**_RUN, "run_attempt": ag.MOST - 1}, _JOBS, 7) == ""
    ran = [_job("test shard 1", c) for c in ("failure", "cancelled", "timed_out")]
    for what, run, jobs, newest in (
            ("a fork's run", {"head_repository": {"full_name": "who/pacer"}}, _JOBS, 7),
            ("a fork that is gone", {"head_repository": None}, _JOBS, 7),
            ("another workflow of that name", {"path": ".github/workflows/mine.yml"}, _JOBS, 7),
            ("one that is running", {"status": "in_progress", "conclusion": None}, _JOBS, 7),
            ("one a newer push replaced", {"conclusion": "cancelled"}, _JOBS, 7),
            ("a green one", {"conclusion": "success"}, _JOBS, 7),
            ("an older one, which would cancel the newer", {}, _JOBS, 8),
            ("one whose like is not known", {}, _JOBS, None),
            ("one started often enough", {"run_attempt": ag.MOST}, _JOBS, 7),
            *((f"a shard that ran and is {j['conclusion']}", {}, [j, *_JOBS[1:]], 7) for j in ran),
            *((f"a lost shard beside one that is {j['conclusion']}", {}, [_LOST, j, *_JOBS[2:]], 7) for j in ran),
            ("the verdict alone", {}, _JOBS[1:], 7)):
        assert ag.why_not({**_RUN, **run}, jobs, newest), f"asked again for {what}"
    print("ok a Mac is asked for again where none was given, and for nothing that ran")


def test_the_run_is_asked_about_as_it_is_now_and_started_once():
    def github(run, jobs, total=None):
        asked = []

        def ask(*args):
            asked.append(args)
            path = args[-1]
            if "/workflows/" in path:
                return {"workflow_runs": [{"id": 7}]}
            if "/jobs?" in path:
                return {"jobs": jobs, "total_count": len(jobs) if total is None else total}
            return run
        return ask, asked

    with tempfile.TemporaryDirectory() as d:
        event = os.path.join(d, "event.json")
        with open(event, "w", encoding="utf-8") as f:
            json.dump({"workflow_run": {**_RUN, "head_branch": "$(false)"}}, f)
        had = {k: os.environ.get(k) for k in ("GITHUB_EVENT_PATH", "GITHUB_REPOSITORY", "GITHUB_STEP_SUMMARY")}
        os.environ.update(GITHUB_EVENT_PATH=event, GITHUB_REPOSITORY="eenndan/pacer")
        os.environ.pop("GITHUB_STEP_SUMMARY", None)
        try:
            for what, run, jobs, total, starts in (
                    ("a lost Mac", _RUN, _JOBS, None, 1),
                    ("somebody was quicker", {**_RUN, "status": "queued", "conclusion": None}, _JOBS, None, 0),
                    ("more jobs than were told", _RUN, _JOBS, 101, 0)):
                ask, asked = github(run, jobs, total)
                assert ag.main([], ask) == 0
                posts = [a for a in asked if "POST" in a]
                assert len(posts) == starts, (what, posts)
                assert all(a[-1] == "repos/eenndan/pacer/actions/runs/7/rerun-failed-jobs" for a in posts)
                assert any("branch=a%2Fb%26c" in a[-1] for a in asked), "a branch's name goes in as a name"
            ask, asked = github(_RUN, _JOBS)
            assert ag.main(["--look", "7"], ask) == 0 and not [a for a in asked if "POST" in a]
        finally:
            for k, v in had.items():
                os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v)
    print("ok the run is read anew, started once, and by --look not at all")


def test_the_workflow_that_asks_again_may_do_no_more():
    with open(os.path.join(os.path.dirname(cs.CI_YML), "ci-again.yml"), encoding="utf-8") as f:
        text = "\n".join(line for line in f.read().splitlines() if not line.lstrip().startswith("#"))
    assert "permissions:\n  actions: write\n  contents: read\njobs:" in text, "its token's rights, all of them"
    assert text.count("permissions:") == 1 and text.count("write") == 1
    assert re.search(r"^on:\n  workflow_run:\n    workflows: \[CI\]\n    types: \[completed\]\n(?=\S)", text, re.M)
    with open(cs.CI_YML, encoding="utf-8") as f:
        assert f.readline() == "name: CI\n", "it waits for a workflow of this name"
    assert text.count("uses:") == 1 and "ref: ${{ github.event.repository.default_branch }}" in text
    assert "persist-credentials: false" in text
    assert re.findall(r"- run: (.*)", text) == ["python3 tests/_ask_again.py"], "nothing of the event in a command"
    assert ag.VERDICT == cs.ci_jobs(cs.ci_text())["ci"]["keys"]["name"]
    print("ok the workflow that asks again: from main, one right to write, one command")


if __name__ == "__main__":
    test_the_plan_is_a_partition_for_every_n()
    test_a_registration_without_a_cost_still_lands()
    test_the_selection_is_the_test_task_s_own()
    test_the_cost_file_reads_and_rejects_a_typo()
    test_a_refresh_takes_each_registration_s_median_over_several_runs()
    test_the_real_decode_suites_are_spread_across_shards()
    test_only_off_path_registrations_carry_a_cost()
    test_ctest_starts_a_shard_s_longest_tests_first()
    test_a_shard_that_did_not_run_its_plan_cleanly_fails()
    test_the_records_check_proves_names_not_a_count()
    test_the_verdict_truth_table()
    test_plan_without_a_build_says_so()
    test_the_shards_are_spared_only_for_a_proof_of_this_very_tree()
    test_a_verdict_on_another_run_s_records()
    test_proved_end_to_end_in_a_repository_of_its_own()
    test_the_workflow_shards_and_one_status_needs_them_all()
    test_the_recording_cache_is_keyed_on_the_lock()
    test_the_caches_are_saved_by_main_only_and_keyed_on_the_lock()
    test_background_steps_are_joined_before_anything_reads_them()
    test_a_background_command_fails_its_join_as_it_would_its_own_step()
    test_the_real_suite_is_partitioned()
    test_a_mac_is_asked_for_again_only_where_github_gave_none()
    test_the_run_is_asked_about_as_it_is_now_and_started_once()
    test_the_workflow_that_asks_again_may_do_no_more()
    print("\nOK: the shards are a partition of the suite, and the one required status needs them all")
