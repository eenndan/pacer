"""CI's test shards: the pull-request gate's registrations, split across parallel runners.

CI ran the whole suite in one job on one 3-core macos-15 runner: ~1050 s of a ~19-minute run
(2026-12-13, 221 registrations, 4104 test-seconds at -j4). More lanes on that runner cannot fix it;
more runners can. So .github/workflows/ci.yml runs N shard jobs (its `shard:` matrix list is N), and
each runs ONE part of the same selection the `test` task makes. This module is the whole contract,
stdlib only, so the aggregate job runs it on a bare ubuntu runner with no pixi and no build:

  plan    --shard k/N   list the registrations the `test` task would run (`ctest --show-only`
                        with the task's OWN selection flags, read from pyproject.toml, never typed
                        twice), bin-pack them by their CI seconds (tests/ci_costs.txt) into N shards,
                        largest first, and write shard k's names for `ctest --tests-from-file`, plus
                        a JSON record of the plan.
  record                after the shard's ctest run: the names in its JUnit file must be exactly
                        the planned ones (ctest IGNORES a name in --tests-from-file it does not
                        know, so a dropped registration would otherwise pass in silence), none
                        failed, none not run but by a skip it asked for (exit 77). The record
                        gains what ran, what was skipped and `ok`, false on any of those.
  verify  DIR           the records check alone, over every shard's record: one listing (same total,
                        same digest) seen by all, shards 1..N each present once, every record ok and
                        re-checked against its own plan, no name in two shards, and the union of
                        what ran equal to the listing BY DIGEST, so names, not a count.
  proved                on a push to main: whether the pull request that brought this commit has
                        tested this very tree. If so it prints that run's id, and the shards are not
                        run again; whatever is missing, red, of another tree or unclear: they run.
  verdict DIR           the required check's whole decision: every shard succeeded, `long` succeeded
                        (or was skipped, on a pull request only), and `verify` holds. With the id
                        from `proved`, on a push only: the records are that run's, each of this tree.
  refresh-costs LOG...  rewrite tests/ci_costs.txt with each registration's median over several
                        CI runs' logs (its header says when).

The partition is deterministic: the same names, costs and N give the same shards whatever order
ctest lists them in. A registration with no cost gets the cost file's median, so a new test always
lands somewhere. Shard 1 also runs the static checks (drift gate, lint, fmt-check, typecheck,
smoke), so it starts with their weight (`@static` in the cost file) and takes fewer tests. With
`--seed-ctest-order` the same costs also set the order ctest starts each shard's tests in, longest
first (`ctest_cost_data`), so the shard's last lane is not a long suite that started late.

Reproduce shard k of N locally (it needs `pixi run build`: it lists what ctest would run; without a
build it says so and exits 2):
  pixi run python tests/_ci_shards.py plan --shard 2/5 --out "$TMPDIR/shard.txt" && pixi run test --tests-from-file "$TMPDIR/shard.txt"
The split follows the listing, so a local build whose registrations differ from CI's (a new test,
a stale build) can give a different shard 2 than CI's: compare the "suite: N registrations
(digest)" line `plan` prints with the one in the CI log.

tests/test_ci_shards.py holds all of it.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shlex
import shutil
import statistics
import subprocess
import sys
import tempfile
import tomllib
import xml.etree.ElementTree as ET

_REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COST_FILE = os.path.join(_REPO, "tests", "ci_costs.txt")
PYPROJECT = os.path.join(_REPO, "pyproject.toml")
CI_YML = os.path.join(_REPO, ".github", "workflows", "ci.yml")
#: The task whose selection the shards split: the pre-PR gate (AGENTS.md).
SUITE_TASK = "test"
#: Every shard job's name starts with this (ci.yml `name: test shard <k>`); refresh-costs reads
#: only those jobs' lines, so the soak and slow tiers' real seconds (their own job) never land on a
#: registration that a shard only reports Skipped.
SHARD_JOB_PREFIX = "test shard"
#: The share of registrations without a cost past which `plan` and the guard WARN (never fail):
#: the partition still covers them (median), it just balances worse. Then refresh the file.
MISSING_COST_WARN = 0.15

#: ctest flags that choose WHICH registrations run, each with one value. The listing repeats
#: exactly these from the task's command line, so the shards split the selection `test` makes.
_SELECT = {"-L", "-LE", "-R", "-E", "--label-regex", "--label-exclude", "--tests-regex",
           "--exclude-regex", "--tests-from-file", "--exclude-from-file"}
#: ctest flags that do not change the selection: (flag, takes a value).
_NOT_SELECT = {"--test-dir": True, "--timeout": True, "--output-on-failure": False}

_COST_HEADER = """\
# CI seconds per registration, at the shard jobs' lane count: the weights tests/_ci_shards.py
# bin-packs the pull-request gate with (largest first, into the N shards of .github/workflows/ci.yml),
# and the order ctest starts each shard's tests in (`plan --seed-ctest-order`, longest first).
# A registration not listed here gets the median of the listed ones, so a new test still lands in a
# shard; when more than 15 % of the suite has no line here, `plan` and tests/test_ci_shards.py warn.
#
# REFRESH it from several finished CI runs of the same code when that warning shows, or when the
# shard jobs' test steps drift more than ~20 % apart (each job's log prints its planned seconds).
# Each registration gets its MEDIAN over the runs: one run's figure is one draw (over ten green runs
# of 2026-12-13 a suite's seconds had a median coefficient of variation of 0.18):
#   for r in <run-id> <run-id> <run-id>; do gh run view $r --log > "$TMPDIR/ci-$r.log"; done
#   python tests/_ci_shards.py refresh-costs "$TMPDIR"/ci-*.log
# It reads only the `test shard` jobs' lines, so the soak and slow tiers' real seconds (their own
# job) never land here. `@static` is NOT refreshed: the wall seconds of shard 1's static steps
# (changelog rule, drift gate, lint, fmt-check, typecheck, smoke, demo check; a median 21.5 s over
# ten runs of 2026-12-13) times its 3 lanes, in test-seconds.
"""


# ------------------------------------------------------------------------------ the selection
def task_argv(pyproject: str = PYPROJECT, task: str = SUITE_TASK) -> list[str]:
    with open(pyproject, "rb") as f:
        t = tomllib.load(f)["tool"]["pixi"]["tasks"][task]
    cmd = t if isinstance(t, str) else t["cmd"]
    return shlex.split(cmd)


def selection_args(argv: list[str]) -> list[str]:
    """The selection flags of a task's ctest command, in order. A flag this module does not know
    is an error, not a guess: it might change the selection, and the shards would then split a
    different suite from the one `test` runs."""
    at = next(i for i, tok in enumerate(argv) if os.path.basename(tok) == "ctest")
    out, rest = [], argv[at + 1:]
    i = 0
    while i < len(rest):
        tok = rest[i]
        flag, eq, val = tok.partition("=")
        if flag in _SELECT:
            if eq:
                out += [flag, val]
                i += 1
            else:
                out += [tok, rest[i + 1]]
                i += 2
        elif flag in _NOT_SELECT:
            i += 1 if (eq or not _NOT_SELECT[flag]) else 2
        else:
            raise ValueError(f"`{SUITE_TASK}` passes ctest {tok!r}, which tests/_ci_shards.py does "
                             "not know: say in _SELECT or _NOT_SELECT whether it changes the "
                             "selection")
    return out


def _ctest_and_build(ctest: str | None, build: str | None) -> tuple[str, str]:
    ctest = ctest or os.environ.get("PACER_CTEST_COMMAND") or shutil.which("ctest") or os.path.join(
        _REPO, ".pixi", "envs", "default", "bin", "ctest")
    build = build or os.environ.get("PACER_CTEST_DIR") or os.path.join(_REPO, "build", "Release")
    return ctest, build


def list_registrations(ctest: str | None = None, build: str | None = None,
                       selection: list[str] | None = None) -> list[str]:
    """The names `ctest` would run for the suite task's selection, in registration order."""
    ctest, build = _ctest_and_build(ctest, build)
    if not os.path.isfile(ctest) and not shutil.which(ctest):
        raise RuntimeError(f"no ctest at {ctest}: run this through pixi (`pixi run python ...`)")
    if not os.path.isfile(os.path.join(build, "CTestTestfile.cmake")):
        raise RuntimeError(f"no build at {build}: run `pixi run build` first (the shards split "
                           "what ctest lists, so there is nothing to split without one)")
    if selection is None:
        selection = selection_args(task_argv())
    proc = subprocess.run([ctest, "--test-dir", build, "--show-only=json-v1", *selection],
                          capture_output=True, text=True, timeout=120)
    if proc.returncode != 0:
        raise RuntimeError(f"ctest --show-only failed ({proc.returncode}): {proc.stderr[-2000:]}")
    names = [t["name"] for t in json.loads(proc.stdout)["tests"]]
    if len(names) != len(set(names)):
        raise RuntimeError("ctest lists a registration twice")
    return names


def digest(names: list[str]) -> str:
    return hashlib.sha256("\n".join(sorted(names)).encode()).hexdigest()[:16]


# ------------------------------------------------------------------------------ the costs
def read_costs(path: str = COST_FILE) -> tuple[dict[str, float], float]:
    """(seconds by registration, shard 1's static preload). Lines: `<seconds> <name>`, `@static
    <seconds>`, comments and blanks. A malformed line is an error: a typo must not drop a cost."""
    costs, static = {}, 0.0
    with open(path, encoding="utf-8") as f:
        for n, line in enumerate(f, 1):
            line = line.split("#", 1)[0].strip()
            if not line:
                continue
            m = re.fullmatch(r"(@static|\d+(?:\.\d+)?)\s+(\S+)", line)
            if m and m.group(1) == "@static" and re.fullmatch(r"\d+(?:\.\d+)?", m.group(2)):
                static = float(m.group(2))
            elif m and m.group(1) != "@static" and m.group(2) not in costs:
                costs[m.group(2)] = float(m.group(1))
            else:
                raise ValueError(f"{path}:{n}: not `<seconds> <name>` or `@static <seconds>`, "
                                 f"or a name twice: {line!r}")
    return costs, static


def missing_costs(names: list[str], costs: dict[str, float]) -> list[str]:
    return sorted(n for n in names if n not in costs)


# ------------------------------------------------------------------------------ the partition
def weights(names: list[str], costs: dict[str, float]) -> dict[str, float]:
    """Each name's seconds, the cost file's median standing in for a name it lacks: the ONE weight
    both the partition and ctest's start order (`ctest_cost_data`) use."""
    known = sorted(costs.values())
    default = statistics.median(known) if known else 1.0
    return {name: costs.get(name, default) for name in set(names)}


#: Suites that decode real video and slow EACH OTHER when one shard runs them at once: placed
#: first, at most ceil(len / N) per shard (one each while the group is no larger than N), and the
#: bin-pack fills the rest around them. Measured: with the shards starting their longest tests
#: first, CI's runs 49129832648 and 49130422155 (2026-12-13) put all three in shard 1, where they
#: started together at t = 0; test_video_view_compare took 72 and 63 s against its 33 s cost,
#: test_export_ghost 59 and 52 against 28, while shard 1's other suites ran at 1.24x and 0.99x.
#: In eleven earlier runs, apart, they never passed 38 and 37 s but once (53). Add a suite only
#: when CI's logs show it doubling beside these. Not a RESOURCE_LOCK: that would serialise them in
#: every local run too.
SPREAD = ("test_export_ghost", "test_frame_step", "test_video_view_compare")


def plan(names: list[str], costs: dict[str, float], n: int,
         static: float = 0.0) -> tuple[list[list[str]], list[float]]:
    """Greedy largest-first bin packing (LPT) of `names` into `n` shards, the `SPREAD` suites
    placed first, at most ceil(len / n) to a shard. Shard 0 (CI's shard 1) starts at `static`. Ties
    break by name, and a shard tie by index, so the result depends only on the set of names, the
    costs and n."""
    if n < 1:
        raise ValueError(f"{n} shards")
    weight = weights(names, costs)
    bins: list[list[str]] = [[] for _ in range(n)]
    load = [0.0] * n
    load[0] = static
    spread = sorted((x for x in SPREAD if x in weight), key=lambda x: (-weight[x], x))
    cap = -(-len(spread) // n)
    for name in spread:
        i = min((j for j in range(n) if sum(x in SPREAD for x in bins[j]) < cap),
                key=lambda j: (load[j], j))
        bins[i].append(name)
        load[i] += weight[name]
    for name in sorted((x for x in weight if x not in spread), key=lambda x: (-weight[x], x)):
        i = min(range(n), key=lambda j: (load[j], j))
        bins[i].append(name)
        load[i] += weight[name]
    return [sorted(b) for b in bins], load


def partition_problems(names: list[str], shards: list[list[str]]) -> list[str]:
    """Why `shards` is not a partition of `names` (empty when it is)."""
    seen: dict[str, int] = {}
    problems = []
    for k, shard in enumerate(shards, 1):
        for name in shard:
            if name in seen:
                problems.append(f"{name} is in shard {seen[name]} and shard {k}")
            seen[name] = k
    problems += [f"{name} is in no shard" for name in sorted(set(names) - set(seen))]
    problems += [f"{name} is in shard {seen[name]} but not in the suite"
                 for name in sorted(set(seen) - set(names))]
    return problems


# ------------------------------------------------------------------------------ the start order
# The partition balances each shard's SUM, but a -j3 shard ends when its last lane does, and ctest
# starts tests in descending cost: a test's COST property, or for a test without one, the cost in
# its build dir's Testing/Temporary/CTestCostData.txt, which a FRESH build dir (every CI run) does
# not have. So in CI most registrations started in registration (alphabetical) order, and a 30-60 s
# suite late in the alphabet (test_lap_column_width, test_quickest_passes) started 90-115 s into a
# ~150 s step and set its end. Replayed over ten green CI runs (2026-12-13), starting each shard's
# tests longest-first by these same costs took the slowest shard's test step down by a median of
# 7.5 s (0-16 s), to within a second of its floor, max(sum / 3, longest test), in every shard.
# `plan --seed-ctest-order` writes that file before the tests, and each run folds its own seconds
# into it. ctest applies a cost from it only to a test whose COST property is 0, so the suite sets
# COST only where the pull-request path never runs the test (footage, soak, slow: CMakeLists.txt).
CTEST_COST_DATA = os.path.join("Testing", "Temporary", "CTestCostData.txt")


def ctest_cost_data(names: list[str], costs: dict[str, float]) -> str:
    """ctest's own cost-data format for `names`: `<name> <runs> <average seconds>` per line, then
    `---` and the (here empty) list of tests that failed last time. One run each: ctest averages
    a later run's own seconds in at its count, so its measurements soon outweigh the seed."""
    weight = weights(names, costs)
    return "".join(f"{n} 1 {weight[n]:.2f}\n" for n in sorted(weight)) + "---\n"


def seed_ctest_order(build: str, names: list[str], costs: dict[str, float]) -> str | None:
    """Write `ctest_cost_data` into `build`, unless the build already has cost data: that is a
    local build's own measurements, better than CI's for that machine. The path written, or None."""
    path = os.path.join(build, CTEST_COST_DATA)
    if os.path.exists(path):
        return None
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(ctest_cost_data(names, costs))
    return path


# ------------------------------------------------------------------------------ the record
#: A skip ctest reports for a test that ASKED to be skipped (exit 77: footage, soak, slow, a missing
#: VideoToolbox session). Any other "not run" — an executable not found, required files missing,
#: a disabled test — is a test that did not run, and a problem.
_SKIP_MESSAGES = ("SKIP_RETURN_CODE", "SKIP_REGULAR_EXPRESSION")


def junit_results(path: str) -> tuple[list[str], list[str], list[str]]:
    """(every testcase name, the ones skipped on purpose, the ones that failed or did not run) of a
    ctest --output-junit file."""
    ran, skipped, bad = [], [], []
    for case in ET.parse(path).getroot().iter("testcase"):
        name = case.get("name")
        ran.append(name)
        skip = case.find("skipped")
        status = case.get("status")
        if status == "run" and case.find("failure") is None and case.find("error") is None:
            continue
        if (status == "notrun" and skip is not None
                and (skip.get("message") or "").startswith(_SKIP_MESSAGES)):
            skipped.append(name)
        else:
            bad.append(f"{name} ({status}: {(skip.get('message') if skip is not None else '') or 'failed'})")
    return ran, skipped, bad


def record_problems(rec: dict, ran: list[str], bad: list[str] = ()) -> list[str]:
    """Why a shard's run does not match its plan: a planned name missing, an unplanned one, a
    name twice, or a planned test that failed or did not run."""
    planned = rec["names"]
    problems = [f"planned but not run: {n}" for n in sorted(set(planned) - set(ran))]
    problems += [f"run but not planned: {n}" for n in sorted(set(ran) - set(planned))]
    if len(ran) != len(set(ran)):
        problems.append("a registration ran twice")
    problems += [f"failed or not run: {b}" for b in bad]
    return problems


def verify_problems(records: list[dict]) -> list[str]:
    """What is wrong across every shard's record: the aggregate job's completeness check. It proves
    NAMES, not a count: each record is re-checked against its own plan, its run must have been
    clean, and the union of what ran must be exactly the shared listing (by digest)."""
    if not records:
        return ["no shard records at all"]
    n = records[0]["of"]
    problems = []
    if {r["of"] for r in records} != {n}:
        problems.append(f"the shards disagree on N: {sorted({r['of'] for r in records})}")
    got = sorted(r["shard"] for r in records)
    if got != list(range(1, n + 1)):
        problems.append(f"shard records {got}, expected 1..{n} once each")
    if len({(r["total"], r["digest"]) for r in records}) != 1:
        problems.append("the shards listed different suites: "
                        + ", ".join(f"shard {r['shard']}: {r['total']} ({r['digest']})"
                                    for r in records))
    for r in records:
        if "ran" not in r:
            problems.append(f"shard {r['shard']} has no record of its run")
            continue
        if r.get("ok") is not True:
            problems.append(f"shard {r['shard']} recorded a failed run: {r.get('problems')}")
        problems += [f"shard {r['shard']}: {p}"
                     for p in record_problems(r, r["ran"], r.get("bad", []))]
    seen: dict[str, int] = {}
    for r in records:
        for name in r.get("ran", []):
            if name in seen:
                problems.append(f"{name} ran in shard {seen[name]} and shard {r['shard']}")
            seen[name] = r["shard"]
    total = records[0]["total"]
    if len(seen) != total or digest(list(seen)) != records[0]["digest"]:
        problems.append(f"the shards ran {len(seen)} distinct registrations ({digest(list(seen))});"
                        f" the listing has {total} ({records[0]['digest']})")
    return problems


#: Every `needs.<job>.result` GitHub can report for a job the aggregate needs.
RESULTS = ("success", "failure", "cancelled", "skipped")
#: The events the workflow runs on.
EVENTS = ("pull_request", "push", "schedule", "workflow_dispatch")


def verdict_problems(event: str, shard_result: str, long_result: str,
                     records: list[dict] | None, proved_by: str = "",
                     tree: str | None = None) -> list[str]:
    """The ONE required check's whole decision. Every shard must have succeeded; the long tier must
    have succeeded, or — on a pull request only, where it never runs — been skipped; and the
    shards' records must prove a partition of the suite (`verify_problems`). Anything else fails.
    `proved_by`: the run whose records these are, when the shards were not run again (`proved`).
    Then, on a push only, they must have been SKIPPED, and each record must be of `tree`, the tree
    checked out here: the same proof, from the run that made it."""
    problems = []
    if proved_by:
        if event != "push":
            problems.append(f"a {event} run runs its own shards; it cannot rest on run {proved_by}")
        if shard_result != "skipped":
            problems.append(f"the shards are {shard_result}, though run {proved_by} stands for them")
        problems += tree_problems(records or [], tree)
    elif shard_result != "success":
        problems.append(f"the test shards did not all succeed: {shard_result}")
    allowed = ("success", "skipped") if event == "pull_request" else ("success",)
    if long_result not in allowed:
        problems.append(f"the soak + slow tiers are {long_result} on a {event} run "
                        f"(accepted: {', '.join(allowed)})")
    problems += verify_problems(records or [])
    return problems


# ------------------------------------------------------------------------------ proved before
#: What the shards of main's own runs leave behind for the next: the compiler's and the recordings'
#: caches, which no other run saves. A merge that touches what fills them runs the shards, so the
#: next pull request finds them filled. This file and the workflow with them: when in doubt, run.
CACHE_SOURCES = re.compile(r"^(pixi\.lock|pyproject\.toml|\.gitmodules|CMake|pacer/|bindings/|3rdparty/"
                           r"|studio/dev/(synth_|make_demo)|tests/_ci_|tests/ci_costs\.txt|tests/CMakeLists\.txt|\.github/workflows/ci\.yml)")


def git(*args: str) -> str | None:
    """What git says here, or None: never a reason to fail, always one to run the shards."""
    try:
        r = subprocess.run(["git", *args], cwd=_REPO, capture_output=True, text=True, timeout=60)
    except (OSError, subprocess.SubprocessError):
        return None
    return r.stdout.strip() if r.returncode == 0 else None


def tree_problems(records: list[dict], tree: str | None) -> list[str]:
    """Why these records say nothing of `tree`: each names the tree its shard had checked out."""
    if not tree:
        return ["the tree checked out here is not known"]
    return [f"shard {r.get('shard')} tested tree {str(r.get('tree'))[:12]}, and this is {tree[:12]}"
            for r in records if r.get("tree") != tree]


def not_proved(event: str, ref: str, tree: str | None, changed: list[str] | None,
               runs: list[dict] | None, records: list[dict], lock: str,
               caches: list[str] | None) -> str:
    """Why the shards have to run on this push, or "" when the newest run of the pull request that
    brought it has proved this very tree. `changed`: the files this push brought to main; `runs`:
    that head's pull-request runs, newest first; `records`: the newest one's; `caches`: the keys
    main has saved, of which those for this `lock` must be there: the run that was to fill them may
    have been cut off by the next merge."""
    if event != "push" or ref != "refs/heads/main":
        return f"a {event} on {ref} runs its own"
    if changed is None:
        return "what this push changed is not known"
    fills = [f for f in changed if CACHE_SOURCES.search(f)]
    if fills:
        return f"{fills[0]} changed, and main's shards fill the caches made from it"
    for kind in ("ccache", *(f"synth-{k}" for k in range(1, max([r.get("of") or 1 for r in records] or [1]) + 1))):
        if not lock or not any(c.startswith(f"{kind}-{lock}-") for c in caches or []):
            return f"main has no cache {kind} for this pixi.lock, and its shards are what fills it"
    if not runs:
        return "no pull request's run of the merged commit is known"
    if runs[0].get("status") != "completed" or runs[0].get("conclusion") != "success":
        return f"the newest run of it, {runs[0].get('id')}, is {runs[0].get('conclusion') or runs[0].get('status')}"
    return "; ".join((tree_problems(records, tree) + verify_problems(records))[:3])


def read_records(directory: str) -> list[dict]:
    if not os.path.isdir(directory):
        return []
    records = []
    for name in sorted(os.listdir(directory)):
        if name.endswith(".json"):
            with open(os.path.join(directory, name), encoding="utf-8") as f:
                records.append(json.load(f))
    return records


# ------------------------------------------------------------------------------ refresh
#: ctest's per-test line: `12/221 Test #45: test_x ......   Passed   12.34 sec` (or ***Skipped,
#: ***Failed, ***Timeout, ***Exception: …): the name, the outcome, then the last number before
#: ` sec`. A `gh run view --log` line starts `<job>\t<step>\t<ISO time> `.
_LOG_LINE = re.compile(r"Test +#\d+: (\S+) .*?(Passed|\*\*\*\w+).* ([0-9]+(?:\.[0-9]+)?) sec\b")
_STAMP = re.compile(r"\t(\d{4}-\d\d-\d\dT[0-9:.]+Z) ")


def timings_from_log(text: str, job_prefix: str = SHARD_JOB_PREFIX) -> dict[str, tuple[float, str]]:
    """(seconds, outcome) per registration from a `gh run view --log` dump, the shard jobs' lines
    only (each line starts with its job's name and a tab). The outcome is `Passed` or ctest's
    `***` word (`***Skipped`, `***Failed`, `***Timeout`, ...)."""
    out = {}
    for line in text.splitlines():
        if not line.startswith(job_prefix):
            continue
        m = _LOG_LINE.search(line)
        if m:
            out[m.group(1)] = (float(m.group(3)), m.group(2))
    return out


def costs_from_log(text: str, job_prefix: str = SHARD_JOB_PREFIX) -> dict[str, float]:
    """Seconds per registration from one log, whatever the outcome."""
    return {name: secs for name, (secs, _) in timings_from_log(text, job_prefix).items()}


def _newest(texts: list[str]) -> int:
    """The index of the log whose run ended last (its latest line stamp); the last given on a tie
    or when no line carries a stamp."""
    stamps = [max(_STAMP.findall(t), default="") for t in texts]
    return max(range(len(texts)), key=lambda i: (stamps[i], i))


#: A log that timed fewer registrations than this is not a shard run's (a wrong job prefix, a
#: cancelled run): refresh-costs refuses it rather than let it thin the median.
MIN_TIMED = 50


def costs_from_logs(texts: list[str], job_prefix: str = SHARD_JOB_PREFIX) -> dict[str, float]:
    """The MEDIAN of each registration's seconds over several runs' logs. One run's figure is one
    draw: across ten green CI runs of 2026-12-13 a suite's seconds varied by a median coefficient
    of variation of 0.18 (0.6 at worst), and a re-cut from one run carried that draw into the plan
    until the next re-cut. Which samples count:
      * a Failed, Timeout or other non-pass sample never does: its seconds are the failure's
        (a timeout's are the ceiling), not the test's;
      * a Skipped one only when the test passed in NO run: in a shard the soak, slow and footage
        registrations always skip, and a skip's second is what they cost there;
      * only names in the NEWEST log: a renamed or deleted test leaves no line behind.
    A name with no sample left gets none (the cost file's median stands in)."""
    if not texts:
        return {}
    runs = [timings_from_log(t, job_prefix) for t in texts]
    passed: dict[str, list[float]] = {}
    skipped: dict[str, list[float]] = {}
    for run in runs:
        for name, (secs, outcome) in run.items():
            if outcome == "Passed":
                passed.setdefault(name, []).append(secs)
            elif outcome == "***Skipped":
                skipped.setdefault(name, []).append(secs)
    out = {}
    for name in runs[_newest(texts)]:
        samples = passed.get(name) or skipped.get(name)
        if samples:
            out[name] = round(statistics.median(samples), 2)
    return out


def write_costs(costs: dict[str, float], static: float, path: str = COST_FILE) -> None:
    lines = [_COST_HEADER, f"@static {static:g}\n"]
    lines += [f"{costs[n]:.2f} {n}\n" for n in sorted(costs, key=lambda x: (-costs[x], x))]
    with open(path, "w", encoding="utf-8") as f:
        f.write("".join(lines))


# ------------------------------------------------------------------------------ reading ci.yml
# The guards that hold the workflow's shape (here, tests/test_typecheck_config.py,
# tests/test_slow_checks.py, tests/test_parallel_suite.py, tests/test_landing_page.py) read it
# through these, by job and by step, so "a step before the tests" means in the same job. No YAML
# library: the env carries none as a declared dependency, and the file's layout is fixed (two-space
# jobs, four-space keys, six-space steps).
def ci_jobs(text: str) -> dict[str, dict]:
    """job id -> {"text": its block, "keys": {key: scalar value}, "steps": [step, ...]} where a
    step is {key: value} with a block scalar (`|` or `>-`) joined back into one string."""
    body = text[text.index("\njobs:\n") + len("\njobs:\n"):]
    parts = re.split(r"^  ([A-Za-z0-9_-]+):[ \t]*\n", body, flags=re.M)
    jobs = {}
    for job_id, block in zip(parts[1::2], parts[2::2], strict=True):
        keys = {m.group(1): m.group(2).strip()
                for m in re.finditer(r"^    ([a-z-]+):[ \t]*(.*)$", block, re.M)}
        steps_text = block.split("\n    steps:\n", 1)[1] if "\n    steps:\n" in block else ""
        jobs[job_id] = {"text": block, "keys": keys, "steps": _steps(steps_text)}
    return jobs


def _steps(text: str) -> list[dict]:
    steps: list[dict] = []
    key = None
    style = ""
    for line in text.splitlines():
        m = re.match(r"^      (- |  )([a-z-]+):[ \t]*(.*)$", line)
        if m:
            if m.group(1) == "- ":
                steps.append({})
            key, value = m.group(2), m.group(3).strip()
            style = value if value in ("|", ">-", ">") else ""
            steps[-1][key] = "" if style else value
        elif key and style and (line.startswith("          ") or not line.strip()):
            sep = "\n" if style == "|" else " "
            got = steps[-1][key]
            steps[-1][key] = (got + sep if got else "") + line.strip()
        elif re.match(r"^        [a-z]", line):
            key, style = None, ""          # a nested mapping (with:, env:) ends a block scalar
    return steps


def ci_text(path: str = CI_YML) -> str:
    with open(path, encoding="utf-8") as f:
        return f.read()


# ------------------------------------------------------------------------------ CLI
def _cmd_plan(a) -> int:
    k, n = (int(x) for x in a.shard.split("/"))
    if not 1 <= k <= n:
        print(f"shard {k} of {n}?", file=sys.stderr)
        return 2
    try:
        names = list_registrations(a.ctest, a.build_dir)
    except RuntimeError as exc:
        print(f"_ci_shards.py plan: {exc}", file=sys.stderr)
        return 2
    costs, static = read_costs(a.costs)
    shards, load = plan(names, costs, n, static)
    problems = partition_problems(names, shards)
    if problems:
        print("NOT A PARTITION:\n  " + "\n  ".join(problems), file=sys.stderr)
        return 1
    missing = missing_costs(names, costs)
    if len(missing) > MISSING_COST_WARN * len(names):
        print(f"::warning::{len(missing)} of {len(names)} registrations have no cost in "
              "tests/ci_costs.txt (the median stands in): refresh it (its header says how)")
    mine = shards[k - 1]
    for j, (s, secs) in enumerate(zip(shards, load, strict=True), 1):
        print(f"shard {j}/{n}: {len(s):3d} registrations, {secs:7.1f} planned test-seconds"
              + ("  <- this job" if j == k else ""))
    print(f"suite: {len(names)} registrations ({digest(names)}), {len(missing)} without a cost")
    text = "".join(f"{name}\n" for name in mine)
    if a.out:
        with open(a.out, "w", encoding="utf-8") as f:
            f.write(text)
    else:
        sys.stdout.write(text)
    if a.seed_ctest_order:
        _, build = _ctest_and_build(a.ctest, a.build_dir)
        seeded = seed_ctest_order(build, mine, costs)
        print(f"ctest starts this shard's tests longest first: seeded {seeded}" if seeded else
              f"ctest start order: kept the build's own {CTEST_COST_DATA}")
        if not os.path.isfile(os.path.join(build, CTEST_COST_DATA)):
            print(f"_ci_shards.py plan: no {CTEST_COST_DATA} in {build} after seeding it",
                  file=sys.stderr)
            return 1
    if a.json:
        with open(a.json, "w", encoding="utf-8") as f:
            json.dump({"shard": k, "of": n, "names": mine, "total": len(names),
                       "digest": digest(names), "planned_s": round(load[k - 1], 1)}, f, indent=1)
    return 0


def _cmd_record(a) -> int:
    """Writes the record whatever happened, with `ok` saying whether the run matched its plan and
    was clean: `verify` refuses a record whose `ok` is not true, so a red shard can never hand the
    aggregate a record it would accept."""
    with open(a.json, encoding="utf-8") as f:
        rec = json.load(f)
    ran, skipped, bad = junit_results(a.junit)
    problems = record_problems(rec, ran, bad)
    rec.update(ran=ran, skipped=skipped, bad=bad, ok=not problems, problems=problems,
               tree=git("rev-parse", "HEAD^{tree}"))
    with open(a.json, "w", encoding="utf-8") as f:
        json.dump(rec, f, indent=1)
    print(f"shard {rec['shard']}/{rec['of']}: {len(ran)} registrations ran ({len(skipped)} "
          f"skipped, {len(bad)} failed or not run) of the suite's {rec['total']}")
    if problems:
        print("THE SHARD DID NOT RUN ITS PLAN CLEANLY:\n  " + "\n  ".join(problems),
              file=sys.stderr)
        return 1
    return 0


def _summary(text: str) -> None:
    print(text)
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as f:
            f.write(text + "\n")


def _run_url(run: str) -> str:
    return (f"{os.environ.get('GITHUB_SERVER_URL', 'https://github.com')}/"
            f"{os.environ.get('GITHUB_REPOSITORY', '')}/actions/runs/{run}")


def _cmd_proved(a) -> int:
    """Asks GitHub for the run that tested the merged commit and reads its records. It exits 0
    whatever it finds, and gives a run only when nothing speaks against it."""
    repo, head = os.environ.get("GITHUB_REPOSITORY", ""), git("rev-parse", "HEAD^2")
    runs, records = None, []
    if head:
        try:
            got = subprocess.run(["gh", "api", f"repos/{repo}/actions/workflows/ci.yml/runs?head_sha={head}"
                                  "&event=pull_request&per_page=5"], capture_output=True, text=True,
                                 timeout=60, check=True)
            runs = json.loads(got.stdout)["workflow_runs"]
            if runs:
                with tempfile.TemporaryDirectory() as d:
                    subprocess.run(["gh", "run", "download", str(runs[0]["id"]), "--repo", repo,
                                    "--pattern", "shard-*", "--dir", d],
                                   capture_output=True, text=True, timeout=120, check=True)
                    records = [r for sub in sorted(os.listdir(d)) for r in read_records(os.path.join(d, sub))]
        except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError) as e:
            print(f"asking for the pull request's run: {type(e).__name__}: {e} {getattr(e, 'stderr', None) or ''}")
    lock, caches = os.environ.get("LOCK", ""), None
    try:
        got = subprocess.run(["gh", "api", f"repos/{repo}/actions/caches?ref=refs/heads/main&per_page=100"
                              "&sort=created_at", "--jq", ".actions_caches[].key"],
                             capture_output=True, text=True, timeout=60, check=True)
        caches = got.stdout.split()
    except (OSError, subprocess.SubprocessError) as e:
        print(f"asking for main's caches: {type(e).__name__}: {e} {getattr(e, 'stderr', None) or ''}")
    changed = git("diff", "--no-renames", "--name-only", "HEAD^1", "HEAD")
    tree = git("rev-parse", "HEAD^{tree}")
    try:
        why = not_proved(a.event, a.ref, tree, None if changed is None else changed.splitlines(),
                         runs, records, lock, caches)
    except (KeyError, TypeError, AttributeError, IndexError) as e:
        why = f"its records cannot be read: {type(e).__name__}: {e}"
    run = "" if why else str(runs[0]["id"])
    _summary(f"### The test shards are not run again\n\nThe pull request's run {_run_url(run)} tested this "
             f"very tree, {tree}, in {len(records)} shards, each of its registrations once. The required "
             "check proves it once more from that run's records." if run else
             f"### The test shards run\n\nNot proved by a pull request: {why}.")
    out = os.environ.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a", encoding="utf-8") as f:
            f.write(f"run={run}\n")
    return 0


def _report(records: list[dict], problems: list[str], proved_by: str = "") -> int:
    rows = [f"| {r['shard']}/{r['of']} | {len(r.get('ran', []))} | {len(r.get('skipped', []))} "
            f"| {r.get('planned_s', '')} |" for r in sorted(records, key=lambda r: r["shard"])]
    skipped = sorted(s for r in records for s in r.get("skipped", []))
    total = records[0]["total"] if records else 0
    report = ["### Test shards", "",
              *([f"**Not run again here.** These records are of {_run_url(proved_by)}, the pull "
                 "request's run of this very tree.", ""] if proved_by else []), "| shard | ran | skipped | planned test-s |", "|---|---|---|---|",
              *rows, "", f"**{sum(len(r.get('ran', [])) for r in records)} of {total}** "
              "registrations ran, each in exactly one shard." if not problems else
              "**FAILED:** " + "; ".join(problems), "",
              f"<details><summary>Skipped by name ({len(skipped)})</summary>", "",
              *[f"- `{s}`" for s in skipped], "", "</details>"]
    _summary("\n".join(report))
    if problems:
        print("::error::" + "; ".join(problems))
        return 1
    return 0


def _cmd_verify(a) -> int:
    records = read_records(a.dir)
    return _report(records, verify_problems(records))


def _cmd_verdict(a) -> int:
    records = read_records(a.dir)
    return _report(records, verdict_problems(a.event, a.shard_result, a.long_result, records,
                                             a.proved_by, git("rev-parse", "HEAD^{tree}")), a.proved_by)


def _cmd_refresh(a) -> int:
    texts = []
    for log in a.log:
        if log == "-":
            texts.append(sys.stdin.read())
        else:
            with open(log, encoding="utf-8") as f:
                texts.append(f.read())
        timed = len(costs_from_log(texts[-1], a.job_prefix))
        if timed < MIN_TIMED:
            print(f"only {timed} timed registrations in {log} under jobs named "
                  f"{a.job_prefix!r}: not rewriting {a.costs}", file=sys.stderr)
            return 1
    costs = costs_from_logs(texts, a.job_prefix)
    _, static = read_costs(a.costs) if os.path.exists(a.costs) else ({}, 0.0)
    write_costs(costs, static, a.costs)
    print(f"{a.costs}: {len(costs)} registrations, {sum(costs.values()):.0f} test-seconds, the "
          f"median of {len(texts)} run{'s' * (len(texts) != 1)}")
    return 0


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = p.add_subparsers(dest="cmd", required=True)
    pl = sub.add_parser("plan", help="write shard k of N's registrations")
    pl.add_argument("--shard", required=True, help="k/N, k counted from 1")
    pl.add_argument("--out", help="the --tests-from-file list (default: stdout)")
    pl.add_argument("--json", help="the shard's record, for `record` and `verify`")
    pl.add_argument("--ctest")
    pl.add_argument("--build-dir")
    pl.add_argument("--costs", default=COST_FILE)
    pl.add_argument("--seed-ctest-order", action="store_true",
                    help="write the shard's costs as the build's ctest cost data (when it has "
                         "none), so ctest starts its longest tests first")
    rc = sub.add_parser("record", help="check a shard's ctest run against its plan")
    rc.add_argument("--json", required=True)
    rc.add_argument("--junit", required=True)
    vf = sub.add_parser("verify", help="the records check alone, over every shard's record")
    vf.add_argument("dir")
    vd = sub.add_parser("verdict", help="the required check: the needed jobs' results + the records")
    vd.add_argument("--event", required=True, choices=EVENTS)
    vd.add_argument("--shard-result", required=True, choices=RESULTS)
    vd.add_argument("--long-result", required=True, choices=RESULTS)
    vd.add_argument("--proved-by", default="", help="the run `proved` gave, or nothing")
    vd.add_argument("dir")
    pv = sub.add_parser("proved", help="on main: the pull request's run that tested this very tree")
    pv.add_argument("--event", required=True)
    pv.add_argument("--ref", required=True)
    rf = sub.add_parser("refresh-costs", help="rewrite the cost file from a CI log")
    rf.add_argument("log", nargs="+", help="`gh run view <id> --log` dumps of several runs (each "
                    "registration gets its median), or - for one on stdin")
    rf.add_argument("--job-prefix", default=SHARD_JOB_PREFIX)
    rf.add_argument("--costs", default=COST_FILE)
    a = p.parse_args(argv)
    return {"plan": _cmd_plan, "record": _cmd_record, "verify": _cmd_verify,
            "verdict": _cmd_verdict, "proved": _cmd_proved, "refresh-costs": _cmd_refresh}[a.cmd](a)


if __name__ == "__main__":
    sys.exit(main())
