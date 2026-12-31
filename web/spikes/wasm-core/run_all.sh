#!/usr/bin/env bash
# run_all.sh BUILD_DIR FIXTURE_DIR OUT_DIR — run the driver of one build (native or wasm) over every
# fixture into OUT_DIR (must not exist). wasm builds run under Node (NODERAWFS).
set -euo pipefail
b="$1"; fx="$2"; out="$3"
mkdir "$out"
if [[ -f "$b/driver.js" ]]; then run=(node "$b/driver.js"); else run=("$b/driver"); fi
for f in stadium drift_noise drift_median drift_band gopro perf10; do
  "${run[@]}" laps "$fx/$f.in" "$out/$f.out"
done
mapfile -t ch < "$fx/gopro.paths" 2>/dev/null || ch=($(cat "$fx/gopro.paths"))
"${run[@]}" gpmf "$out/gpmf.out" "${ch[@]}"
