"""Asks GitHub once more for a Mac, where a CI run got none (SRV-94).

    python3 tests/_ask_again.py             # in .github/workflows/ci-again.yml, after each CI run
    python3 tests/_ask_again.py --look RUN  # what it would do about that run; it asks for nothing

WHY. GitHub drops a job it found no Mac for within 15 minutes: 9 of 13 asks on 2026-12-29. Not a
step of it ran, the run is red, and somebody had to see that and press "Re-run failed jobs", up to
six times a batch.

No rule is softened by it. A job that ran one step and is red is red, and then nothing is asked for
again, a lost shard beside it neither: "failed jobs" would try the red one a second time with it.
The required check still wants every shard and every record.

It runs from `main` alone, on `workflow_run`, whose token may write to Actions and to nothing else.
So nothing a pull request says is run here or trusted: of the event only the run's number is taken,
a fork's run is left alone, and no code, no artifact and no title of it is read.
"""
import argparse
import json
import os
import subprocess
import sys
from urllib.parse import quote

#: So often a run may be started in all, the first time with it: then somebody should look.
MOST = 7
#: The one workflow this is for: anybody who may push could call another by its name.
CI = ".github/workflows/ci.yml"
#: The required check: red whenever a shard is missing, and no reason of its own.
VERDICT = "build + test + lint (macos-14 / arm64)"


def lost(job):
    """GitHub had no machine for it: dropped before a step was run, on no runner."""
    return job["conclusion"] == "cancelled" and not job.get("steps") and not job.get("runner_id")


def why_not(run, jobs, newest):
    """Why this run is left as it is, or "" where its lost jobs may be asked for again. `newest`:
    the id of the newest run of that branch and event: an older one, started again, would cancel it."""
    home = (run.get("repository") or {}).get("full_name")
    if not home or (run.get("head_repository") or {}).get("full_name") != home:
        return "it is of a fork"
    if (run.get("path") or "").split("@")[0] != CI:
        return f"it is of {run.get('path')}"
    if run["status"] != "completed":
        return f"it is {run['status']}"
    if run["conclusion"] != "failure":   # replaced by a newer push, or stopped by hand: "cancelled"
        return f"it ended as {run['conclusion']}"
    if not any(lost(j) for j in jobs):
        return "no job of it was without a machine"
    red = [j["name"] for j in jobs if j["conclusion"] not in ("success", "skipped") and not lost(j)
           and j["name"] != VERDICT]
    if red:
        return f"{', '.join(red)} did run, and is red"
    if run["id"] != newest:
        return "there is a newer run of the same"
    if run["run_attempt"] >= MOST:
        return f"it was started {run['run_attempt']} times already"
    return ""


def ask(*args):
    """What `gh api` answers, as JSON; it raises where GitHub refuses."""
    r = subprocess.run(["gh", "api", *args], capture_output=True, text=True, timeout=60)
    if r.returncode:
        raise RuntimeError(r.stderr.strip() or r.stdout.strip())
    return json.loads(r.stdout or "null")


def say(text):
    print(text)
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as f:
            f.write(text + "\n")


def main(argv=None, ask=ask):
    p = argparse.ArgumentParser(description=(__doc__ or "").split("\n")[0])
    p.add_argument("--look", type=int, metavar="RUN", help="only say what it would do")
    look = p.parse_args(argv).look
    if look is None:
        with open(os.environ["GITHUB_EVENT_PATH"], encoding="utf-8") as f:
            number = int(json.load(f)["workflow_run"]["id"])
    else:
        number = look
    api = f"repos/{os.environ.get('GITHUB_REPOSITORY', 'eenndan/pacer')}/actions"
    # As it is now, not as the event has it: somebody may have been quicker.
    run = ask(f"{api}/runs/{number}")
    got = ask(f"{api}/runs/{number}/jobs?per_page=100")
    same = ask(f"{api}/workflows/{int(run['workflow_id'])}/runs?per_page=1&event={quote(run['event'], safe='')}"
               f"&branch={quote(run['head_branch'] or '', safe='')}")["workflow_runs"]
    jobs = got["jobs"]
    why = why_not(run, jobs, same[0]["id"] if same else None)
    if got["total_count"] != len(jobs):
        why = why or f"only {len(jobs)} of its {got['total_count']} jobs are known"
    name = f"Run {number}, started {run['run_attempt']} of at most {MOST} times"
    if why:
        say(f"{name}: left as it is, for {why}.")
        return 0
    gone = ", ".join(j["name"] for j in jobs if lost(j))
    if look is not None:
        say(f"{name}: would be asked for again, for GitHub had no machine for {gone}.")
        return 0
    ask("-X", "POST", f"{api}/runs/{number}/rerun-failed-jobs")
    say(f"{name}: asked for again. GitHub had no machine for {gone}; no step of that had run.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
