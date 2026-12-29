import { defineConfig } from 'vite'
// @ts-expect-error a plain .mjs build script, no declarations
import { swPlugin } from './scripts/sw-plugin.mjs'
// @ts-expect-error a plain .mjs build script, no declarations
import { cspPlugin } from './scripts/csp-plugin.mjs'
// @ts-expect-error a plain .mjs build script, no declarations
import { workerPlugin } from './scripts/worker-plugin.mjs'
// @ts-expect-error a plain .mjs build script, no declarations
import { chunkPlugin } from './scripts/chunk-plugin.mjs'
// @ts-expect-error a plain .mjs build script, no declarations
import { textPlugin } from './scripts/text-plugin.mjs'
// @ts-expect-error a plain .mjs build script, no declarations
import { hoverPlugin } from './scripts/hover-plugin.mjs'
// @ts-expect-error a plain .mjs build script, no declarations
import { cutPlugin } from './scripts/cut-plugin.mjs'
// @ts-expect-error a plain .mjs build script, no declarations
import { iconPlugin } from './scripts/icon-plugin.mjs'

// The dev server and preview send the same isolation headers public/_headers gives the
// static site, so SharedArrayBuffer / cross-origin behaviour matches production locally.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

/** Seven signs of what is in a file and not eight: no zip makes them smaller, and each name is said many times over, 5 KB of the page (SRV-96). With six Rollup has no room for so many files. sw.js and size.mjs go by it. */
const names = { entryFileNames: 'assets/[name]-[hash:7].js', chunkFileNames: 'assets/[name]-[hash:7].js', assetFileNames: 'assets/[name]-[hash:7][extname]' }

export default defineConfig({
  // Relative asset URLs: the page works from any path (a Pages preview, a sub-folder), and
  // core.wasm (public/) resolves against BASE_URL in the page and the worker alike.
  base: './',
  // Of this worktree alone (WEB-204): node_modules may be a link that several share.
  cacheDir: '.vite',
  // dist/sw.js with the precache manifest (WEB-21), written after everything else.
  // dist/_headers' Content-Security-Policy, and the same header from `vite preview` (WEB-41).
  // Every import() tried once more when it fails (WEB-133).
  // Text sizes in rem, from the px of the sources (WEB-278).
  // A :hover only where there is a mouse (SRV-76).
  // The icons the first screen does not name come with what names them (SRV-96).
  // The workers of films are of this build, and share its files (SRV-96).
  plugins: [workerPlugin(), iconPlugin(), textPlugin(), cutPlugin(), hoverPlugin(), chunkPlugin(), swPlugin(), cspPlugin()],
  esbuild: { jsx: 'automatic', jsxImportSource: 'preact' },
  build: {
    target: 'es2022',
    // terser and not esbuild: 37 KB less of 1,686 gzipped, 3 of them in the first load, for a build of 36 s in place of 17 (SRV-96).
    minify: 'terser', terserOptions: { ecma: 2020, compress: { passes: 2 } },
    // -webkit-user-select, and -webkit-backdrop-filter for Safari 17, wherever the plain one stands (WEB-234).
    cssTarget: ['chrome111', 'safari17'],
    // Keep the entry chunk free of the modulepreload polyfill: the critical path is small
    // and every lazy chunk is fetched on idle by main.ts anyway.
    modulePreload: { polyfill: false },
    // What keeps two videos together, apart from the player: a clip of two laps is made with the one and without the other (WEB-267).
    // A chunk names what it uses itself, and not all that brings with it as well (SRV-89): Rollup's way to have those come sooner, 6,000 names, 81 KB of
    // the page gzipped. Here they come at once anyway: index.html names the first page's, chunk-plugin.mjs asks for each later one's.
    // Preact in one: its smallest part, 291 bytes, was a file of its own that some 200 others each named in a line, 5 KB of them gzipped (SRV-94).
    // With it two small ones that nearly every page brings: as files of their own they cost 0.5 KB of the first load, most of it names (SRV-105).
    // And five more of 170 to 570 bytes, all but one or two of which the first page brings already: Icon alone was named by 155 others. 3 KB less in all, and the first load no larger (SRV-103).
    // mediabunny by its name: the service worker may do without it (sw-plugin.mjs).
    rollupOptions: { output: { ...names, hoistTransitiveImports: false, manualChunks: (id) => (/\/compare\/(elementEngine|pictureAlign)\.ts$/.test(id) ? 'elementEngine' : /\/node_modules\/preact\/(dist|hooks|jsx-runtime)\/|\/src\/(kit\/(lang|back|textSize|inWords|scrub|Icon)|friends\/names)\.tsx?$/.test(id) ? 'preact' : id.includes('/mediabunny/') ? 'mediabunny.worker' : undefined), onlyExplicitManualChunks: true } },
  },
  // The scan worker imports modules; an ES-module worker keeps its chunks shared and small.
  worker: { format: 'es', rollupOptions: { output: names } },
  server: { headers: isolation },
  preview: { headers: isolation },
})
