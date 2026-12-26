// node instantiate.mjs BUILD_DIR... — compile / instantiate time of core_api.wasm (best of 20),
// and the full Emscripten factory (glue + instantiate + runtime init) cold, in one process.
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";
for (const dir of process.argv.slice(2)) {
  const bytes = readFileSync(`${dir}/core_api.wasm`);
  const t0 = performance.now();
  const factory = (await import(pathToFileURL(`${dir}/core_api.js`).href)).default;
  const m = await factory();
  const cold = performance.now() - t0;
  let bc = 1e9, bi = 1e9;
  const mod0 = await WebAssembly.compile(bytes);
  const imports = {};
  for (const { module, name, kind } of WebAssembly.Module.imports(mod0)) {
    imports[module] ??= {};
    imports[module][name] = kind === "function" ? () => 0 : kind === "memory" ? new WebAssembly.Memory({ initial: 256, maximum: 32768 }) : undefined;
  }
  for (let i = 0; i < 20; i++) {
    const a = performance.now();
    const mod = await WebAssembly.compile(bytes);
    const b = performance.now();
    await WebAssembly.instantiate(mod, imports);
    const c = performance.now();
    bc = Math.min(bc, b - a); bi = Math.min(bi, c - b);
  }
  // smoke: the exported API is live
  const l = m._laps_new(); m._laps_free(l);
  const flags = readFileSync(`${dir}.flags`, "utf8").trim();
  console.log(`${flags.padEnd(34)} cold factory ${cold.toFixed(2)} ms | compile ${bc.toFixed(2)} ms | instantiate ${bi.toFixed(2)} ms`);
}
