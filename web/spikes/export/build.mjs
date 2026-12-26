import * as esbuild from 'esbuild';
import { cpSync } from 'node:fs';
await esbuild.build({ entryPoints: ['src/main.js', 'src/worker.js'], bundle: true, format: 'esm',
  outdir: 'dist', minify: true, sourcemap: false, target: 'chrome120' });
cpSync('public/index.html', 'dist/index.html');
