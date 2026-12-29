"""The test files that need nothing built, on any machine with Python and numpy (SRV-94).

    python tests/_unbuilt.py            # every file of tests/unbuilt.txt, each as CTest runs it
    python tests/_unbuilt.py --find     # which files are well here and stand in no list

WHY. ci.yml, and with it the whole suite, runs on Macs and only for what goes to `main`. A pull
request into `web/main` that adds a test, a refusal or a row to a document was asked nothing: three
tests of #1828 stood in no runner, so nothing ran them, and test_layering said so a batch later,
with everybody waiting. These files are plain Python; Linux answers them in under a minute.

The Mac stays the gate. This proves nothing about what is built, drawn or played.
"""
import argparse
import os
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
LIST = os.path.join(HERE, "unbuilt.txt")
#: A file that is stuck is red and not waited for: the slowest of them takes 30 s on one processor.
LIMIT_S = 240


def listed(path=LIST):
    """The names in the list, in its order."""
    with open(path, encoding="utf-8") as f:
        return [s for s in (line.split("#")[0].strip() for line in f) if s]


def clocked(name):
    """Whether the file reads a clock: then it may hold a time that a Mac took."""
    with open(os.path.join(HERE, name + ".py"), encoding="utf-8") as f:
        return bool(re.search(r"\b(perf_counter|process_time|monotonic|timeit)(_ns)?\(", f.read()))


def faults(names, there):
    """What is wrong with the list itself, given the test files there are."""
    out = [f"{n}: in the list, and there is no tests/{n}.py" for n in names if n not in there]
    return out + [f"{n}: twice in the list" for n in sorted({n for n in names if names.count(n) > 1})]


def run(name):
    """(name, exit code, seconds, output) of one file, as its registration runs it: a plain script."""
    env = dict(os.environ, PACER_APP_SUPPORT_JAIL="1", QT_QPA_PLATFORM="offscreen",
               OPENBLAS_NUM_THREADS="1")
    start = time.monotonic()
    try:
        done = subprocess.run([sys.executable, os.path.join(HERE, name + ".py")], cwd=ROOT, env=env,
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=LIMIT_S)
        code, said = done.returncode, done.stdout
    except subprocess.TimeoutExpired as e:
        code, said = "stuck", e.stdout or b""
    return name, code, time.monotonic() - start, said.decode("utf-8", "replace")


def main(argv=None):
    p = argparse.ArgumentParser(description=(__doc__ or "").split("\n")[0])
    p.add_argument("--find", action="store_true", help="the files that are well here and not listed")
    find = p.parse_args(argv).find
    there = sorted(f[:-3] for f in os.listdir(HERE) if f.startswith("test_") and f.endswith(".py"))
    names = listed()
    wrong = faults(names, there)
    for w in wrong:
        print(f"FAIL  {w}")
    ask = [n for n in there if n not in names] if find else [n for n in names if n in there]
    if not ask:
        print("FAIL  there is nothing to ask")
        return 1
    start, bad = time.monotonic(), len(wrong)
    with ThreadPoolExecutor(os.cpu_count() or 2) as pool:
        for name, code, took, said in pool.map(run, ask):
            if find:
                if code == 0 and not clocked(name):
                    print(f"could be listed: {name}  {took:.1f} s")
                continue
            print(f"{'ok  ' if code == 0 else 'FAIL'}  {name}  {took:.1f} s")
            if code != 0:
                bad += 1
                print("\n".join("      " + line for line in said.rstrip().split("\n")[-40:]))
    print(f"{len(ask)} files, {bad} red, {time.monotonic() - start:.0f} s")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
