#!/usr/bin/env bash
# Spike (a) end to end. Needs: ~/.pixi/bin/pixi, the main checkout's env python (native `pacer`
# deployed), network for emsdk. Every output goes into fresh mktemp -d directories.
#   bash web/spikes/wasm-core/repro.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; cd "$here"
PY="${PY:-$(git rev-parse --path-format=absolute --git-common-dir)/../.pixi/envs/default/bin/python}"
export PY
git -C ../../.. submodule update --init --recursive
pixi() { ~/.pixi/bin/pixi run --manifest-path "$here/pixi.toml" "$@"; }

# 1. emsdk 4.0.9 in a temp dir (conda-forge's emscripten 4.0.9 ships a too-old binaryen)
E="$(mktemp -d)"; git clone -q --depth 1 https://github.com/emscripten-core/emsdk.git "$E/emsdk"
"$E/emsdk/emsdk" install 4.0.9 >/dev/null && "$E/emsdk/emsdk" activate 4.0.9 >/dev/null
export EMSDK="$E/emsdk"; export PATH="$(ls -d "$EMSDK"/node/*/bin):$PATH"

# 2. fixtures + the Python bindings' answers
W="$(mktemp -d)"; echo "work dir: $W"
PACER_APP_SUPPORT_JAIL=1 QT_QPA_PLATFORM=offscreen TZ=UTC "$PY" export_fixtures.py "$W/fx"

# 3. builds: desktop-equivalent native, native made portable, wasm variants
pixi ./build.sh "$W/nat" native ""
SPIKE_CMAKE_ARGS=-DSPIKE_MUSL_LIBM=ON pixi ./build.sh "$W/nat_musl" native "-ffp-contract=off"
pixi ./build.sh "$W/w_o3s" wasm "-O3 -msimd128"
pixi ./build.sh "$W/w_oz" wasm "-Oz"

# 4. run + compare bit for bit
for b in nat nat_musl w_o3s w_oz; do ./run_all.sh "$W/$b" "$W/fx" "$W/r_$b"; done
echo "### native (desktop flags) vs Python bindings";  ./compare_all.sh "$W/r_nat" "$W/fx"
echo "### wasm -O3 -msimd128 vs Python bindings";     ./compare_all.sh "$W/r_w_o3s" "$W/fx"
echo "### wasm -O3 -msimd128 vs native nofma+musl";   ./compare_all.sh "$W/r_w_o3s" "$W/r_nat_musl"
echo "### wasm -Oz vs wasm -O3 -msimd128";            ./compare_all.sh "$W/r_w_oz" "$W/r_w_o3s"

# 5. timing
for f in gopro perf10 perf100; do
  echo "== bench $f"
  "$W/nat/driver" bench "$W/fx/$f.in" 8 | tail -1
  "$W/nat_musl/driver" bench "$W/fx/$f.in" 8 | tail -1
  node "$W/w_o3s/driver.js" bench "$W/fx/$f.in" 8 | tail -1
done
echo "-O3 -msimd128" > "$W/w_o3s.flags"; node instantiate.mjs "$W/w_o3s"
ls -l "$W"/w_*/core_api.wasm "$W"/w_*/driver.wasm
