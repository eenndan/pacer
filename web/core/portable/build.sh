#!/usr/bin/env bash
# Build the portable native twin of core.wasm (WEB-25, WEB-PLAN §3.3 part 1): the SAME sources as
# web/core/build.sh — pacer/{geometry,laps} (datatypes is header-only) + web/core/api.cpp — built
# for the host with clang, plus driver.cpp, under the two rules that make a native build compute
# what wasm32 computes, bit for bit:
#   * -ffp-contract=off, as the wasm build: no fused multiply-add (arm64 would fuse otherwise);
#   * musl's cos/sin/atan2 — the very files emsdk compiles into core.wasm, read from $EMSDK —
#     linked as object files in place of the host libm (Apple's / glibc's differ in the last bit).
#     -fno-builtin-* keeps clang from fusing sin+cos into sincos/__sincos_stret (which would bypass
#     them) and from constant-folding them with the compiler's own libm.
# sqrt, the only other math call, is correctly rounded by IEEE 754 everywhere.
#
#   web/core/portable/build.sh OUT_DIR [extra clang flags]   ->  OUT_DIR/driver
#
# Extra flags go after the rules, so `-ffp-contract=fast` there is the negative control.
# Needs $EMSDK (emsdk 4.0.9, as web/core/build.sh) and clang/clang++ (CC/CXX override).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../../.." && pwd)"
out="$1"; shift
: "${EMSDK:?need EMSDK (emsdk 4.0.9): the musl sources come from it}"
CC="${CC:-clang}"; CXX="${CXX:-clang++}"
musl="$EMSDK/upstream/emscripten/system/lib/libc/musl/src"
nobuiltin=(-fno-builtin-sin -fno-builtin-cos -fno-builtin-atan2 -fno-builtin-sincos)
inc=(-I"$here/shim" -I"$musl/internal")
[[ "$(uname)" == Darwin ]] && inc=(-I"$here/shim/darwin" "${inc[@]}")

mkdir -p "$out"
objs=()
for f in cos sin atan2 atan __cos __sin __rem_pio2 __rem_pio2_large; do
  "$CC" -c -O3 -ffp-contract=off -fno-builtin -w "${inc[@]}" \
    '-Dhidden=__attribute__((visibility("hidden")))' "$@" "$musl/math/$f.c" -o "$out/musl_$f.o"
  objs+=("$out/musl_$f.o")
done
# Object files, not an archive: an archive member is pulled only for an undefined symbol, and the
# host libm would satisfy cos/sin/atan2 first. Symbols in the executable's own objects win.
"$CXX" -std=c++23 -O3 -ffp-contract=off "${nobuiltin[@]}" -DNDEBUG -I"$root" "$@" \
  "$root/pacer/geometry/geometry.cpp" "$root/pacer/laps/laps.cpp" "$root/web/core/api.cpp" \
  "$here/driver.cpp" "${objs[@]}" -o "$out/driver"
# Prove the musl copies are the ones linked: the executable must define them itself.
nm "$out/driver" | grep -Eq ' T _?atan2$' || { echo "build.sh: atan2 not linked from musl" >&2; exit 1; }
echo "portable driver: $out/driver"
