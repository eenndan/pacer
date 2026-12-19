#!/usr/bin/env bash
# compare_all.sh A_DIR B_DIR — compare.py over every fixture output (B_DIR may be the fixture dir,
# whose *.py.out are the Python bindings' answers).
a="$1"; b="$2"; py="${PY:-python3}"
for f in stadium drift_noise drift_median drift_band gopro perf10 gpmf; do
  bf="$b/$f.out"; [[ -f "$bf" ]] || bf="$b/$f.py.out"
  echo "== $f"; "$py" "$(dirname "$0")/compare.py" "$a/$f.out" "$bf" | grep -v "bit-diff=      0" || true
done
