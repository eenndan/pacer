#!/usr/bin/env bash
# Build web/public/core.wasm: pacer/{geometry,laps} (datatypes is header-only) + web/core/api.cpp,
# compiled UNCHANGED with emsdk 4.0.9 into a standalone wasm with a plain C ABI. No Emscripten JS
# glue: web/src/core/index.ts instantiates it with a three-function import stub.
#
#   web/core/build.sh            # uses $EMSDK, else web/core/.emsdk/, else installs it there
#
# Why emsdk and not conda-forge's emscripten 4.0.9: that package ships a binaryen too old for its
# own emcc (the spike, web/spikes/wasm-core). Why em++ directly and not CMake: three translation
# units, and CMake's C++23 module scan runs the host clang-scan-deps on emcc TUs.
#
# Flags: -O3 (the spike measured -Oz 9% smaller and 30% slower; neither matters at this size),
# -ffp-contract=off (no fused multiply-add, so the wasm equals a portable native build of the same
# sources bit for bit — the first half of the golden gate, WEB-PLAN §3.3), no threads, no SIMD
# (no measured gain), no wasm exceptions (the TS wrapper bounds-checks instead; a throw aborts).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
EMSDK_VERSION=4.0.9

if [[ -z "${EMSDK:-}" ]]; then
  EMSDK="$here/.emsdk"
  if [[ ! -x "$EMSDK/upstream/emscripten/em++" ]]; then
    git clone -q --depth 1 https://github.com/emscripten-core/emsdk.git "$EMSDK"
    "$EMSDK/emsdk" install "$EMSDK_VERSION" >/dev/null
    "$EMSDK/emsdk" activate "$EMSDK_VERSION" >/dev/null
  fi
fi
EMXX="$EMSDK/upstream/emscripten/em++"
"$EMXX" --version | head -1 | grep -q " $EMSDK_VERSION " || {
  echo "build.sh: need emsdk $EMSDK_VERSION at $EMSDK" >&2; exit 2; }

exports=(pc_alloc pc_free pc_abi_version pc_laps_new pc_laps_free pc_laps_set_points
         pc_laps_set_origin pc_laps_min_max pc_laps_set_lines pc_laps_pick_random_start
         pc_laps_point_count pc_laps_count pc_laps_sample_count pc_lap_info pc_lap_columns
         pc_track_columns pc_sectors_recorded pc_sector_info pc_cs_local pc_cs_global
         pc_segment_ratio)
exp=$(printf '_%s,' "${exports[@]}"); exp=${exp%,}

out="$root/web/public/core.wasm"
mkdir -p "$(dirname "$out")"
"$EMXX" -std=c++23 -O3 -ffp-contract=off -DNDEBUG -I"$root" \
  "$root/pacer/geometry/geometry.cpp" "$root/pacer/laps/laps.cpp" "$here/api.cpp" \
  -sSTANDALONE_WASM=1 --no-entry -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=4MB \
  -sSTACK_SIZE=256KB -sEXPORTED_FUNCTIONS="$exp" -sFILESYSTEM=0 \
  -o "$out"
raw=$(wc -c <"$out" | tr -d ' '); gz=$(gzip -9c "$out" | wc -c | tr -d ' ')
echo "core.wasm: $raw bytes, $gz gz"
