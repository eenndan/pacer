"""The list of tests Linux asks for web/main (tests/unbuilt.txt, tests/_unbuilt.py) is a real one.

WHY. It is there so that a red comes with the pull request and not a batch later. A name that no
longer exists, a file that fails without a word, or an empty list would make it green for nothing.
"""
import contextlib
import io
import os
import re
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import _unbuilt  # noqa: E402


def test_every_name_in_the_list_is_a_test_file_once():
    there = [f[:-3] for f in os.listdir(HERE) if f.startswith("test_") and f.endswith(".py")]
    names = _unbuilt.listed()
    assert names and not _unbuilt.faults(names, there), _unbuilt.faults(names, there)
    assert "test_layering" in names, "the one it was made for"
    assert _unbuilt.faults(["test_a", "test_a", "test_gone"], ["test_a"]) == [
        "test_gone: in the list, and there is no tests/test_gone.py", "test_a: twice in the list"]


def test_none_of_them_holds_a_time_that_a_mac_took():
    assert _unbuilt.clocked("test_lap_race"), "the one that was red for it"
    late = [n for n in _unbuilt.listed() if _unbuilt.clocked(n)]
    assert not late, f"these read a clock, and belong to the Mac alone: {late}"


def _asked(files, names):
    """(exit code, what was said) of the runner over a folder with these files and this list."""
    with tempfile.TemporaryDirectory() as d:
        for name, text in files.items():
            with open(os.path.join(d, name + ".py"), "w", encoding="utf-8") as f:
                f.write(text)
        with open(os.path.join(d, "unbuilt.txt"), "w", encoding="utf-8") as f:
            f.write("# a list\n" + "\n".join(names) + "\n")
        here, listed, said = _unbuilt.HERE, _unbuilt.listed, io.StringIO()
        _unbuilt.HERE, _unbuilt.listed = d, lambda: listed(os.path.join(d, "unbuilt.txt"))
        try:
            with contextlib.redirect_stdout(said):
                return _unbuilt.main([]), said.getvalue()
        finally:
            _unbuilt.HERE, _unbuilt.listed = here, listed


def test_a_red_file_a_missing_one_and_an_empty_list_are_red():
    fine, red = "print('fine')\n", "raise SystemExit('it is not so')\n"
    code, said = _asked({"test_a": fine}, ["test_a"])
    assert code == 0 and "1 files, 0 red" in said, said
    code, said = _asked({"test_a": fine, "test_b": red}, ["test_a", "test_b"])
    assert code == 1 and "FAIL  test_b" in said and "it is not so" in said, said
    code, said = _asked({"test_a": fine}, ["test_a", "test_gone"])
    assert code == 1 and "test_gone" in said, said
    code, said = _asked({"test_a": fine}, [])
    assert code == 1 and "nothing to ask" in said, said


def test_linux_asks_the_ruff_that_the_lock_has():
    root = os.path.dirname(HERE)
    with open(os.path.join(root, ".github", "workflows", "web-python.yml"), encoding="utf-8") as f:
        asked = re.search(r"ruff==([\d.]+)", f.read())
    with open(os.path.join(root, "pixi.lock"), encoding="utf-8") as f:
        locked = re.search(r"/ruff-([\d.]+)-", f.read())
    assert asked and locked and asked[1] == locked[1], (asked, locked)


if __name__ == "__main__":
    test_every_name_in_the_list_is_a_test_file_once()
    test_none_of_them_holds_a_time_that_a_mac_took()
    test_a_red_file_a_missing_one_and_an_empty_list_are_red()
    test_linux_asks_the_ruff_that_the_lock_has()
    print("ok")
