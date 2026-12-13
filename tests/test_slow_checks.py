"""Every slow check is a registration of its own, runs where it should, and never reads as a pass.

The owner ruled `pixi run test` must take 2-3 minutes (2026-12-12), and on 2026-12-13 ruled three
re-measurements off the pull-request path into a `slow` tier (tests/_slow.py); the same day the
sweep ruling moved ten exhaustive sweeps there, each with a per-PR cut left in its file. A tier like that
fails quietly in five ways, and this holds each (seconds budget: 4 s, nearly all
of it parsing every test file, once; no Qt, no bindings):
  * a check declared in a file's SLOW_CHECKS but not registered would never run anywhere; one
    registered but not declared exits 2 — the `add_slow_test` lines and the declarations are the
    same set, and the function sets the skip code and the `slow` label;
  * a file that declares SLOW_CHECKS but does not dispatch `_slow.run` first in its `__main__`
    would run its ordinary suite under `slow.<check>` and report a slow check passed that never ran;
  * `run` maps an unset PACER_SLOW to the skip code, a misspelt one to 2, a failure to 1;
  * the tier must run somewhere: `test-slow` sets PACER_SLOW=1 and selects `-L slow`, CI sets it
    on exactly the soak's condition, and the release checklist runs `test-slow` before a tag; and
    `test` / `test-fast` do not set it, so a pull request reports each one Skipped by name;
  * the tier holds what was ruled into it and nothing else: a behaviour guard never moves here,
    and a new candidate goes with its seconds first (`RULED`); and each moved sweep keeps a
    per-PR test in its file (`SWEEPS`), so nothing ends up running only in the slow tier.
"""
import ast
import functools
import os
import re
import sys
import tomllib

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

import _slow  # noqa: E402

#: The owner's ruling of 2026-12-13, by file: the three re-measurements the slow tier may hold.
RULED = {
    ("test_quickest_passes", "test_the_luck_term_is_what_the_probe_re_measures_on_a_small_seed_set"),
    ("test_measured_figures", "test_the_clip_refusals_are_their_probe_s_figures"),
    ("test_measured_figures", "test_the_motion_refusal_is_its_probe_s_figures"),
    ("test_measured_figures", "test_the_story_refusals_are_their_probe_s_figures"),
    ("test_measured_figures", "test_the_corner_refusals_are_their_probe_s_figures"),
    ("test_lap_column_width", "test_the_column_opens_at_one_width_per_window_size_over_the_whole_sweep"),
}

#: The sweep ruling (tests/_slow.py, 2026-12-13): an exhaustive sweep's whole matrix, by file,
#: each -> the per-PR test that keeps its cut on every pull request.
SWEEPS = {
    ("test_quickest_sectors",
     "test_lines_keep_the_strip_every_word_and_every_row_reachable_over_every_window"):
        "test_lines_keep_the_strip_every_word_and_every_row_reachable",
    ("test_export_broadcast",
     "test_every_frame_the_dialog_offers_lays_out_clear_and_safe_on_every_dialog_frame"):
        "test_every_frame_the_dialog_offers_lays_out_clear_and_safe",
    ("test_export_level_gap",
     "test_broadcast_extras_and_the_best_lap_are_byte_identical_in_both_palettes"):
        "test_broadcast_extras_and_the_best_lap_are_byte_identical",
    ("test_export_pill_budget", "test_no_run_paints_outside_its_pill_over_the_whole_sweep"):
        "test_no_run_paints_outside_its_pill",
    ("test_export_pass",
     "test_every_export_opens_on_the_frame_showing_at_its_start_from_every_start"):
        "test_every_export_opens_on_the_frame_showing_at_its_start",
    ("test_coaching",
     "test_every_corner_the_theme_names_is_on_the_headlines_shortlist_over_every_seed"):
        "test_every_corner_the_theme_names_is_on_the_headlines_shortlist",
    ("test_coaching", "test_the_docked_page_jumps_and_compares_without_widening_at_every_width"):
        "test_the_docked_page_jumps_and_compares_without_widening",
    ("test_pb_toast", "test_the_toast_never_lands_on_panel_chrome_at_every_size"):
        "test_the_toast_never_lands_on_panel_chrome",
    ("test_pb_toast", "test_the_toast_does_not_cover_the_row_it_is_announcing_at_every_size"):
        "test_the_toast_does_not_cover_the_row_it_is_announcing",
    ("test_coaching_panel_layout",
     "test_the_pair_and_the_rows_actions_never_share_a_width_at_every_width"):
        "test_the_pair_and_the_rows_actions_never_share_a_width",
}
RULED |= set(SWEEPS)


@functools.cache
def _trees() -> dict[str, ast.Module]:
    """Every tests/test_*.py, parsed once per process (the parse is nearly all of this file's time)."""
    return {name: ast.parse(open(os.path.join(HERE, name), encoding="utf-8").read())
            for name in sorted(os.listdir(HERE))
            if name.startswith("test_") and name.endswith(".py")}


def _declared() -> set[tuple[str, str]]:
    """(file, check) for every name in a module-level `SLOW_CHECKS = (...)`, read with ast."""
    found = set()
    for name, tree in _trees().items():
        defs = {n.name for n in tree.body if isinstance(n, ast.FunctionDef)}
        for node in tree.body:
            if (isinstance(node, ast.Assign) and len(node.targets) == 1
                    and isinstance(node.targets[0], ast.Name)
                    and node.targets[0].id == "SLOW_CHECKS"):
                for elt in node.value.elts:
                    assert isinstance(elt, ast.Name) and elt.id in defs, (
                        f"{name}: SLOW_CHECKS names {ast.unparse(elt)}, not a function of it")
                    found.add((name[:-3], elt.id))
    return found


def _cmake() -> str:
    return open(os.path.join(HERE, "CMakeLists.txt"), encoding="utf-8").read()


def _registered(cmake: str) -> set[tuple[str, str]]:
    return set(re.findall(r"^add_slow_test\((\w+) (\w+)\)", cmake, re.M))


def _tasks() -> dict:
    with open(os.path.join(ROOT, "pyproject.toml"), "rb") as f:
        return tomllib.load(f)["tool"]["pixi"]["tasks"]


def test_every_slow_check_is_registered_under_its_own_name():
    declared, registered = _declared(), _registered(_cmake())
    assert declared, "no file declares SLOW_CHECKS — this check has gone vacuous"
    assert declared == registered, (
        f"declared, not registered (it would never run): {sorted(declared - registered)}; "
        f"registered, not declared (it would exit 2): {sorted(registered - declared)}")
    body = re.search(r"function\(add_slow_test file check\)(.*?)endfunction\(\)", _cmake(), re.S)
    assert body, "add_slow_test is gone from tests/CMakeLists.txt"
    assert f"SKIP_RETURN_CODE {_slow.SKIP_RETURN_CODE}" in body.group(1), (
        "add_slow_test must set the skip code, or every pull request FAILS each slow check")
    assert re.search(r"LABELS slow\b", body.group(1)), "add_slow_test lost its `slow` label"
    jail = _cmake().index("KEEP THIS LAST")
    assert all(_cmake().index(f"add_slow_test({f} {c})") < jail for f, c in registered)
    print(f"ok {len(declared)} slow checks, each registered once, skip code and label set")


def _dispatches(tree: ast.Module) -> bool:
    """Whether the file's `if __name__ == "__main__":` block, before anything else it runs, does
    `if _slow.requested(): sys.exit(_slow.run(SLOW_CHECKS…))` — a direct statement of that block,
    so no ordinary test can run first."""
    main = [n for n in tree.body if isinstance(n, ast.If)
            and ast.unparse(n.test).replace("'", '"') == '__name__ == "__main__"']
    for stmt in (main[0].body if main else []):
        if (isinstance(stmt, ast.If) and ast.unparse(stmt.test) == "_slow.requested()"
                and stmt.body and isinstance(stmt.body[0], ast.Expr)
                and re.fullmatch(r"sys\.exit\(_slow\.run\(SLOW_CHECKS\b.*\)\)",
                                 ast.unparse(stmt.body[0].value))):
            return True
        if not isinstance(stmt, (ast.Import, ast.ImportFrom, ast.If)):
            return False        # something else ran first: an ordinary test could have started
    return False


def test_every_file_with_slow_checks_dispatches_them():
    """A file that lists a check in SLOW_CHECKS but forgot `_slow.run` in its `__main__` would run
    its ORDINARY suite under `slow.<check>`, exit 0, and CTest would report a slow check passed that
    never ran. The negative controls are the shapes that must fail."""
    files = sorted({f for f, _c in _declared()})
    missing = [f for f in files if not _dispatches(_trees()[f + ".py"])]
    assert not missing, (f"declare SLOW_CHECKS but never dispatch `_slow.run(SLOW_CHECKS)` from "
                         f"`__main__` (each slow.<check> would pass without running): {missing}")
    good = ("if __name__ == '__main__':\n    import _slow\n    if _slow.requested():\n"
            "        sys.exit(_slow.run(SLOW_CHECKS))\n    main()\n")
    assert _dispatches(ast.parse(good))
    for bad in (good.replace("_slow.run(SLOW_CHECKS)", "main()"),          # no dispatch
                good.replace("    import _slow\n", "    main()\n    import _slow\n"),   # too late
                good.replace("sys.exit(_slow.run(SLOW_CHECKS))", "_slow.run(SLOW_CHECKS)"),
                "def f():\n    pass\n"):                                    # no __main__ at all
        assert not _dispatches(ast.parse(bad)), bad
    print(f"ok {len(files)} files with slow checks dispatch them from __main__ first")


def test_the_tier_holds_what_was_ruled_into_it():
    declared = _declared()
    assert declared <= RULED, (
        f"in the slow tier without a ruling: {sorted(declared - RULED)} — a behaviour guard never "
        "moves there; propose a re-measurement or a sweep with its seconds first")
    print(f"ok the slow tier holds {len(declared)} of the {len(RULED)} ruled checks")


def test_every_moved_sweep_keeps_its_cut_on_every_pull_request():
    """A sweep moves its WHOLE matrix to the slow tier and leaves a per-PR cut behind (tests/_slow.py):
    the cut must still be a test function of the same file, outside SLOW_CHECKS (that its runner
    reaches it, tests/test_layering.py holds) — or the behaviour would be proved only after a
    merge."""
    declared = _declared()
    missing = []
    for (file, check), cut in SWEEPS.items():
        assert (file, check) in declared, f"{file}: {check} is no longer a slow check"
        tree = _trees()[file + ".py"]
        defs = {n.name for n in tree.body if isinstance(n, ast.FunctionDef)}
        if cut not in defs or (file, cut) in declared:
            missing.append((file, cut))
    assert not missing, f"a moved sweep lost its per-PR cut (it would run nowhere per PR): {missing}"
    print(f"ok {len(SWEEPS)} moved sweeps each keep their per-PR cut")


def test_a_slow_check_runs_only_where_asked_and_fails_loudly():
    calls = []

    def fine():
        calls.append("fine")

    def broken():
        raise AssertionError("a re-measure moved")
    checks = (fine, broken)
    keep = os.environ.pop(_slow.ENV, None)
    try:
        assert _slow.run(checks, ["x", _slow.FLAG, "fine"]) == _slow.SKIP_RETURN_CODE
        assert calls == [], "a slow check ran without PACER_SLOW=1"
        os.environ[_slow.ENV] = "yes"
        assert _slow.run(checks, ["x", _slow.FLAG, "fine"]) == 2      # misspelt: never a skip
        os.environ[_slow.ENV] = "1"
        codes = {fn.__name__: _slow.run(checks, ["x", _slow.FLAG, fn.__name__]) for fn in checks}
        assert codes == {"fine": 0, "broken": 1}, codes
        assert _slow.run(checks, ["x", _slow.FLAG, "typo"]) == 2
    finally:
        os.environ.pop(_slow.ENV, None)
        if keep is not None:
            os.environ[_slow.ENV] = keep
    print("ok skipped without PACER_SLOW=1, 2 on a misspelt value or name, 1 on a failure")


def test_the_tier_runs_somewhere_and_not_on_a_pull_request():
    tasks = _tasks()
    slow = tasks["test-slow"]
    assert "-L slow" in slow["cmd"] and (slow.get("env") or {}).get(_slow.ENV) == "1", slow
    for name in ("test", "test-fast"):
        assert _slow.ENV not in (tasks[name].get("env") or {}), (
            f"`{name}` sets {_slow.ENV}: the slow tier would run on every pull request")
        m = re.search(r"-E '([^']*)'", tasks[name]["cmd"])
        hit = [c for _f, c in _declared() if m and re.search(m.group(1), f"slow.{c}")]
        assert not hit, f"`{name}` excludes slow checks, so they vanish from its report: {hit}"
    ci = open(os.path.join(ROOT, ".github", "workflows", "ci.yml"), encoding="utf-8").read()
    soak = re.search(r"^\s*PACER_SOAK: (.+)$", ci, re.M)
    slow_env = re.search(rf"^\s*{_slow.ENV}: (.+)$", ci, re.M)
    assert soak and slow_env and slow_env.group(1) == soak.group(1), (
        f"CI must set {_slow.ENV} on the soak's condition: {soak and soak.group(1)!r} vs "
        f"{slow_env and slow_env.group(1)!r}")
    agents = open(os.path.join(ROOT, "AGENTS.md"), encoding="utf-8").read()
    release = agents[agents.index("**Release:**"):]
    assert "pixi run test-slow" in release.split("\n\n")[0], (
        "AGENTS.md's release checklist no longer runs `pixi run test-slow` before tagging")
    print("ok test-slow runs the tier, CI runs it on the soak's condition, the release runs it")


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    failed = 0
    for t in tests:
        try:
            t()
        except Exception as exc:  # noqa: BLE001
            failed += 1
            import traceback
            traceback.print_exc()
            print(f"FAIL {t.__name__}: {exc}")
    if failed:
        print(f"\n{failed}/{len(tests)} slow-check tests FAILED")
        sys.exit(1)
    print(f"\nALL {len(tests)} slow-check tests passed")
