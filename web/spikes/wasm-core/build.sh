#!/usr/bin/env bash
# Spike (a) build: build.sh OUT_DIR native|wasm "COMPILE_FLAGS" ["LINK_FLAGS"]
#   native: Apple clang (/usr/bin/c++, the compiler the desktop _pacer.so is built with), -O3.
#   wasm:   emsdk 4.0.9 (EMSDK=<emsdk dir>), emcmake; COMPILE_FLAGS carries -O3/-Oz/-msimd128/...
# Run under the spike's pixi env (cmake, ninja): pixi run --manifest-path pixi.toml ./build.sh ...
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="$1"; kind="$2"; cflags="${3:-}"; lflags="${4:-}"
if [[ -e "$out" ]]; then echo "refusing: $out exists" >&2; exit 2; fi
if [[ "$kind" == native ]]; then
  cmake -S "$here" -B "$out" -G Ninja -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_C_COMPILER=/usr/bin/cc -DCMAKE_CXX_COMPILER=/usr/bin/c++ -DSPIKE_FLAGS="$cflags" ${SPIKE_CMAKE_ARGS:-} >/dev/null
else
  # shellcheck disable=SC1091
  source "$EMSDK/emsdk_env.sh" >/dev/null 2>&1
  emcmake cmake -S "$here" -B "$out" -G Ninja -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_C_FLAGS_RELEASE="-DNDEBUG" -DCMAKE_CXX_FLAGS_RELEASE="-DNDEBUG" \
    -DSPIKE_FLAGS="$cflags" \
    -DSPIKE_LINK_FLAGS="-sNODERAWFS=1 -sALLOW_MEMORY_GROWTH=1 -sEXIT_RUNTIME=1 $cflags $lflags" >/dev/null
fi
cmake --build "$out" >/dev/null
