"""The type-check gate's allow-list (ARCH-8), held to its ratchet.

`pixi run typecheck` runs pyright (pinned in pixi.lock) in basic mode over an EXPLICIT list of
Qt-free core modules, `pyrightconfig.json`'s "include". CI runs it before the test step. Pyright is
the check itself. This file pins what pyright cannot see about its own input:

  * the list is sorted, with no duplicates, so two PRs that each add a module touch different
    lines and a reviewer reads one list;
  * every listed file exists. Pyright prints a note for an include that matches nothing and still
    exits 0 (measured on 1.1.414), so a renamed module would leave the gate without a word;
  * every listed module is in the Qt-free core: `studio/*.py` outside test_layering's QT_REACHING.
    Over the whole of studio/ pyright reported 1,101 errors on main on 2026-09-24, mostly
    PySide6/pyqtgraph stub noise, and that is why the gate is scoped;
  * every Qt-free core module is EITHER listed OR named in NOT_YET below, never both. That is the
    ratchet: a module moves from NOT_YET into the list in the PR that makes it clean, NOT_YET only
    shrinks, and a NEW Qt-free module must be classified. It joins the list in the PR that creates
    it; putting it in NOT_YET instead is a choice the diff shows;
  * the settings that make a green run mean something (basic mode, the binding stubs on
    extraPaths, the locked env as the venv, the env's Python version), the task, the exact pyright
    pin, and the CI step running before the tests — in the shard job that runs them, which the
    one required check needs, so the tests cannot pass that check without the type check.

To take a module off NOT_YET: `pixi run typecheck studio/<module>.py` lists its errors. Fix them with
annotation or narrowing changes that alter no behaviour (`pixi run golden` unmoved), then move the
name from NOT_YET into the include list.

Pure stdlib: no Qt, no pacer, no pyright. Run:  python tests/test_typecheck_config.py
"""
import json
import os
import re
import sys
import tomllib

_TESTS = os.path.dirname(os.path.abspath(__file__))
_REPO = os.path.dirname(_TESTS)
sys.path.insert(0, _TESTS)
from test_layering import QT_REACHING, _modules  # the one definition of "Qt-free"

# Qt-free core modules that pyright (basic) does not pass yet. This set only shrinks. 14 modules
# with 146 errors between them when the gate landed (2026-09-24); 9 left after GATES-4 took five
# JSON stores off it, 4 after GATES-6 took the five analysis services, 1 after GATES-5 took the
# session facade and its readers, coaching and export_data (2026-09-29). focus waits for the
# first-open freeze (docs/DECISIONS.md) to end: its 6 errors need code narrowing, the freeze lets
# the ratchet change only annotations there, and the first focus.py editor after the freeze takes
# it off.
NOT_YET = {"focus"}

# A subpackage module (`studio/overlay/layout.py`) is named as test_layering names it: "overlay/layout".
_ENTRY = re.compile(r"studio/((?:\w+/)?\w+)\.py")


def _read(*parts):
    with open(os.path.join(_REPO, *parts), encoding="utf-8") as fh:
        return fh.read()


def _config() -> dict:
    """pyrightconfig.json without its full-line // comments (pyright reads JSONC, json does not)."""
    text = _read("pyrightconfig.json")
    return json.loads("\n".join(ln for ln in text.splitlines() if not ln.lstrip().startswith("//")))


def _core() -> set[str]:
    return set(_modules()) - QT_REACHING


def allow_list_problems(include, not_yet, core, exists) -> list[str]:
    """Every way `include` + `not_yet` break the ratchet, as sentences. [] means none."""
    problems = []
    if include != sorted(include):
        problems.append("the include list is not sorted")
    for entry in sorted({e for e in include if include.count(e) > 1}):
        problems.append(f"{entry} is listed {include.count(entry)} times")
    listed = set()
    for entry in dict.fromkeys(include):
        m = _ENTRY.fullmatch(entry)
        if not m:
            problems.append(f"{entry!r} is not a studio/<module>.py path")
        elif not exists(entry):
            problems.append(f"{entry} does not exist: pyright skips it and still exits 0, so the "
                            "module has left the gate. Point the entry at its new name")
        elif m.group(1) not in core:
            problems.append(f"{entry} reaches Qt (test_layering.QT_REACHING). The gate is scoped "
                            "to the Qt-free core, where a clean run is not stub noise")
        else:
            listed.add(m.group(1))
    for name in sorted(listed & not_yet):
        problems.append(f"{name} is type-checked AND in NOT_YET: delete it from NOT_YET")
    for name in sorted(not_yet - core):
        problems.append(f"NOT_YET names {name}, which is not a Qt-free core module (renamed, "
                        "deleted, or it reaches Qt now): remove it")
    for name in sorted(core - listed - not_yet):
        problems.append(f"studio/{name}.py is a Qt-free core module that is neither type-checked "
                        "nor in NOT_YET: add it to pyrightconfig.json's include and keep "
                        "`pixi run typecheck` green (a new module joins the gate in the PR that "
                        "creates it)")
    return problems


def _exists(entry):
    return os.path.isfile(os.path.join(_REPO, entry))


def test_the_allow_list_keeps_its_ratchet():
    include, core = _config()["include"], _core()
    problems = allow_list_problems(include, NOT_YET, core, _exists)
    assert not problems, "pyrightconfig.json / NOT_YET:\n  " + "\n  ".join(problems)
    print(f"test_the_allow_list_keeps_its_ratchet OK: {len(include)} of {len(core)} Qt-free core "
          f"modules type-checked, {len(NOT_YET)} not yet")


def test_each_rule_catches_its_planted_break():
    """Every sentence above, planted once on a copy of the real inputs and caught by name."""
    include, core = list(_config()["include"]), _core()
    first, second = include[0], include[1]
    name = _ENTRY.fullmatch(second).group(1)
    planted = {
        "unsorted": ([second, first] + include[2:], NOT_YET, core),
        "duplicate": (include[:2] + [second] + include[2:], NOT_YET, core),
        "missing": (sorted(include + ["studio/zz_renamed_away.py"]), NOT_YET, core),
        "qt": (sorted(include + ["studio/app.py"]), NOT_YET, core),
        "both": (include, NOT_YET | {name}, core),
        "stale": (include, NOT_YET | {"zz_gone"}, core),
        "unclassified": ([first] + include[2:], NOT_YET, core),
        # A subpackage module is an entry like any other: dropped, it is unclassified; a missing
        # one is caught by path, like a top-level module.
        "sub-unclassified": ([e for e in include if e != "studio/overlay/layout.py"], NOT_YET,
                             core),
        "sub-missing": (sorted(include + ["studio/overlay/zz_gone.py"]), NOT_YET, core),
    }
    expect = {
        "unsorted": "the include list is not sorted",
        "duplicate": f"{second} is listed 2 times",
        "missing": "studio/zz_renamed_away.py does not exist",
        "qt": "studio/app.py reaches Qt",
        "both": f"{name} is type-checked AND in NOT_YET",
        "stale": "NOT_YET names zz_gone",
        "unclassified": f"studio/{name}.py is a Qt-free core module that is neither",
        "sub-unclassified": "studio/overlay/layout.py is a Qt-free core module that is neither",
        "sub-missing": "studio/overlay/zz_gone.py does not exist",
    }
    for key, (inc, todo_set, qt_free) in planted.items():
        caught = allow_list_problems(inc, todo_set, qt_free, _exists)
        assert len(caught) == 1 and caught[0].startswith(expect[key]), (key, caught)
    print(f"test_each_rule_catches_its_planted_break OK: {len(planted)} planted breaks, "
          "each caught alone")


def test_the_settings_that_make_a_green_run_mean_something():
    cfg = _config()
    assert cfg["typeCheckingMode"] == "basic", cfg["typeCheckingMode"]
    # Without the stubs every `pacer.X` is Unknown, and a misspelt binding passes silently.
    assert "bindings/pacer" in cfg["extraPaths"], cfg["extraPaths"]
    assert os.path.isfile(os.path.join(_REPO, "bindings", "pacer", "pacer", "__init__.pyi"))
    # The locked env, not whichever python is first on PATH.
    assert (cfg["venvPath"], cfg["venv"]) == (".pixi/envs", "default"), cfg
    running = f"{sys.version_info.major}.{sys.version_info.minor}"
    assert cfg["pythonVersion"] == running, (
        f"pyrightconfig.json checks as Python {cfg['pythonVersion']} but the env runs {running}")
    print(f"test_the_settings_that_make_a_green_run_mean_something OK: basic, Python {running}")


def test_the_task_the_pin_and_the_ci_step():
    with open(os.path.join(_REPO, "pyproject.toml"), "rb") as fh:
        pixi = tomllib.load(fh)["tool"]["pixi"]
    task = pixi["tasks"]["typecheck"]
    assert task["cmd"] == "pyright", task
    # The conda wrapper otherwise asks pypi.org for a newer version on every run.
    assert task["env"]["PYRIGHT_PYTHON_IGNORE_WARNINGS"] == "1", task
    pin = pixi["dependencies"]["pyright"]
    assert re.fullmatch(r"==\d+\.\d+\.\d+", pin), f"pyright must be pinned exactly, not {pin!r}"
    ci = _read(".github", "workflows", "ci.yml")
    problems = ci_typecheck_problems(ci)
    assert not problems, "\n".join(problems)
    # Each rule bites on a planted copy of the workflow.
    plants = {
        "the required check stops needing the shards": ("needs: [proved, shard, long]",
                                                        "needs: [proved, long]"),
        "typecheck in a shard the matrix lacks": (
            "        if: matrix.shard == 1\n        run: pixi run typecheck",
            "        if: matrix.shard == 9\n        run: pixi run typecheck"),
        "typecheck allowed to fail": ("        run: pixi run typecheck",
                                      "        continue-on-error: true\n"
                                      "        run: pixi run typecheck"),
        "no typecheck step": ("        run: pixi run typecheck", "        run: pixi run lint"),
    }
    for what, (old, new) in plants.items():
        assert old in ci, f"the plant {what!r} no longer applies: {old!r} is not in ci.yml"
        assert ci_typecheck_problems(ci.replace(old, new, 1)), f"ci.yml with {what} passed"
    smoke = "        run: QT_QPA_PLATFORM=offscreen pixi run smoke"
    after = ci.replace("        run: pixi run typecheck", "        run: pixi run lint", 1).replace(
        smoke, "        run: pixi run typecheck", 1)
    assert smoke in ci and ci_typecheck_problems(after), "ci.yml type-checking AFTER the tests passed"
    print(f"test_the_task_the_pin_and_the_ci_step OK: pyright {pin[2:]}, before the tests in CI "
          f"({len(plants)} plants caught)")


def ci_typecheck_problems(ci: str) -> list[str]:
    """CI runs `pixi run typecheck`, and the tests cannot pass the required check without it.
    Since 2026-12-13 the suite runs in N shard jobs (tests/_ci_shards.py): the typecheck step must
    be in the job that runs the suite, BEFORE its test step, in a shard the matrix has, never
    allowed to fail; and the required check (`if: always()`, tests/test_ci_shards.py) must need
    that job — so a red typecheck turns a shard red, and a red shard turns the required check red."""
    import _ci_shards
    jobs = _ci_shards.ci_jobs(ci)
    problems = []
    suite = [(jid, j) for jid, j in jobs.items()
             if any(re.match(r"pixi run test\s", s.get("run", "")) for s in j["steps"])]
    if len(suite) != 1:
        return [f"expected one job running `pixi run test`, found {[jid for jid, _ in suite]}"]
    jid, job = suite[0]
    runs = [s.get("run", "") for s in job["steps"]]
    check = [i for i, r in enumerate(runs) if r == "pixi run typecheck"]
    test = next(i for i, r in enumerate(runs) if re.match(r"pixi run test\s", r))
    if not check or check[0] > test:
        problems.append(f"CI must run `pixi run typecheck` in a step before the tests (job {jid})")
    else:
        step = job["steps"][check[0]]
        if step.get("continue-on-error", "false") != "false":
            problems.append("CI's typecheck step may fail without failing its job")
        cond = step.get("if", "")
        m = re.fullmatch(r"matrix\.shard == (\d+)", cond)
        shards = re.search(r"^        shard: \[([0-9, ]+)\]", job["text"], re.M)
        listed = {int(x) for x in shards.group(1).split(",")} if shards else set()
        if cond and not (m and int(m.group(1)) in listed):
            problems.append(f"CI's typecheck step runs `if: {cond}`, in no shard the matrix has "
                            f"({sorted(listed)})")
    required = [j for j in jobs.values()
                if j["keys"].get("name") == "build + test + lint (macos-14 / arm64)"]
    needs = set(re.findall(r"[\w-]+", required[0]["keys"].get("needs", ""))) if required else set()
    if jid not in needs:
        problems.append(f"the required check does not need `{jid}`, the job that type-checks and "
                        "runs the tests")
    return problems


def _run_all():
    tests = [
        test_the_allow_list_keeps_its_ratchet,
        test_each_rule_catches_its_planted_break,
        test_the_settings_that_make_a_green_run_mean_something,
        test_the_task_the_pin_and_the_ci_step,
    ]
    for fn in tests:
        fn()
    print(f"\n{len(tests)} type-check config tests passed")


if __name__ == "__main__":
    _run_all()
