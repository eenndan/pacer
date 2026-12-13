#!/usr/bin/env bash
# CI's background steps: start a command in one workflow step, join it in a later one.
#
#   tests/_ci_bg.sh start NAME CMD [ARG...]   start CMD in the background and return at once
#   tests/_ci_bg.sh join NAME [SECONDS]       wait for it (600 s at most), print its output, and
#                                             exit with ITS exit code
#
# WHY. A shard job's steps run one after another, and two of its setup steps wait on the network
# while the CPU idles (and the other way round): the submodule fetch (~7 s of the old checkout
# step) can run under setup-pixi's cache restore (~25 s), and the build (~9 s, CPU) under the
# recordings' cache restore (~5.5 s, network). Measured over ten green pull-request runs of
# 2026-12-13; .github/workflows/ci.yml says where each one starts and joins.
#
# THE CONTRACT, held by tests/test_ci_shards.py (the script and the workflow):
#   * a joined command fails its join step exactly as it would have failed its own step: same
#     exit code, its whole output printed there;
#   * every start has a join later in the same job (a command never joined could fail unseen);
#   * the background command holds none of the starting step's output pipes, so the start step
#     returns at once and the runner never waits on it;
#   * a command that died without an exit code (killed) fails its join at once, and a join past
#     its deadline fails (exit 124) with the output so far, instead of hanging the job.
set -u

dir="${CI_BG_DIR:-${RUNNER_TEMP:-${TMPDIR:-/tmp}}/ci-bg}"

usage() {
    echo "usage: $0 start NAME CMD [ARG...] | join NAME [SECONDS]" >&2
    exit 2
}

[ $# -ge 2 ] || usage
verb=$1
name=$2
shift 2
case "$name" in
    *[!A-Za-z0-9_-]* | "") echo "_ci_bg.sh: a NAME is letters, digits, - and _: $name" >&2; exit 2 ;;
esac
log="$dir/$name.log"
rc="$dir/$name.rc"
pid="$dir/$name.pid"

case "$verb" in
start)
    [ $# -ge 1 ] || usage
    mkdir -p "$dir"
    if [ -e "$pid" ]; then
        echo "_ci_bg.sh: $name was started already in this job" >&2
        exit 2
    fi
    # Every descriptor of the background command points at its log or /dev/null: a child that
    # kept the step's stdout open would make the runner wait for it to end. Not `nohup`: macOS's
    # refuses to start without a console ("can't detach from console") and exits 127; hangups
    # are ignored by the trap instead.
    bash -c 'trap "" HUP; "$@" > "$0" 2>&1 < /dev/null; echo $? > "$0.rc.tmp"; mv "$0.rc.tmp" "${0%.log}.rc"' \
        "$log" "$@" > /dev/null 2>&1 < /dev/null &
    echo $! > "$pid"
    disown
    echo "started $name in the background (pid $!): $*"
    ;;
join)
    [ $# -le 1 ] || usage
    deadline=${1-600}
    # A positive whole number of seconds: `1s` would make every comparison below fail and the
    # join wait without a deadline.
    case "$deadline" in
        "" | *[!0-9]*) echo "_ci_bg.sh: a deadline is whole seconds: $deadline" >&2; exit 2 ;;
    esac
    if [ "$deadline" -le 0 ]; then
        echo "_ci_bg.sh: a deadline is at least 1 s: $deadline" >&2
        exit 2
    fi
    if [ ! -e "$pid" ]; then
        echo "_ci_bg.sh: $name was never started in this job" >&2
        exit 2
    fi
    start=$SECONDS
    while [ ! -e "$rc" ]; do
        if ! kill -0 "$(cat "$pid")" 2> /dev/null && [ ! -e "$rc" ]; then
            cat "$log" 2> /dev/null
            echo "_ci_bg.sh: $name ended without an exit code (killed?)" >&2
            exit 1
        fi
        if [ $((SECONDS - start)) -ge "$deadline" ]; then
            cat "$log" 2> /dev/null
            echo "_ci_bg.sh: $name still running after ${deadline} s" >&2
            exit 124
        fi
        sleep 0.2
    done
    code=$(cat "$rc")
    cat "$log"
    echo "joined $name: exit $code, $((SECONDS - start)) s waited here"
    exit "$code"
    ;;
*)
    usage
    ;;
esac
