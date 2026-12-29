import { fileURLToPath } from 'node:url'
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
// @ts-expect-error a plain .mjs build script, no declarations
import { namesPlugin } from './scripts/names-plugin.mjs'
// @ts-expect-error a plain .mjs build script, no declarations
import { mapPlugin } from './scripts/map-plugin.mjs'
// @ts-expect-error a plain .mjs build script, no declarations
import { trimPlugin } from './scripts/trim-plugin.mjs'

// The dev server and preview send the same isolation headers public/_headers gives the
// static site, so SharedArrayBuffer / cross-origin behaviour matches production locally.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

/** Seven signs of what is in a file and not eight: no zip makes them smaller, and each name is said many times over, 5 KB of the page (SRV-96). With six Rollup has no room for so many files; map-plugin.mjs cuts them to five once it is done. */
const names = { entryFileNames: 'assets/[name]-[hash:7].js', chunkFileNames: 'assets/[name]-[hash:7].js', assetFileNames: 'assets/[name]-[hash:7][extname]' }

/** A file that several pages share is asked for by none of them by name, and each of 4,300 lines says what it is called: it has the first letter of it alone, 8 KB of the page (SRV-104.39). `npm run size` knows the whole name. But for those that a walk or the size looks for. */
const WHOLE = /^(iconsMore|fromSession|ownLaps|letters|Sheet|say|walk|drive|mediabunny.*|.*worker.*)$/
const chunkFileNames = (c: { facadeModuleId: string | null; isDynamicEntry: boolean; name: string }): string => (c.facadeModuleId || c.isDynamicEntry || WHOLE.test(c.name) ? names.chunkFileNames : names.chunkFileNames.replace('[name]', c.name[0]!))

const WORKERS = ['export/media.worker.ts', 'export/export.worker.ts', 'video/proxy.worker.ts', 'video/film.worker.ts', 'talk/sound.worker.ts', 'compare/filmPlace.worker.ts']
/** What index.html asks for before anything else, whichever page it is (chunk-plugin.mjs `boot`): what these two import. */
const BOOT = ['social/SocialApp.tsx', 'social/nav.ts']
/** All of it is one file (SRV-100): it was 41, each named by up to 318 others in a line of its own, 1,800 lines for what is there anyway. What a worker of the page's build has too stays by itself, for that has no page;
 *  and what the entry itself needs, or it would wait for all of this, and the first picture for a style sheet: 0.3 s of a slow line. */
let opens: Set<string> | null = null
function opening(info: (id: string) => { importedIds: readonly string[] } | null): Set<string> {
  if (opens) return opens
  const src = fileURLToPath(new URL('src/', import.meta.url)), of = (from: readonly string[], got = new Set<string>()): Set<string> => { for (const id of from) if (!got.has(id)) { got.add(id); of(info(id)?.importedIds ?? [], got) } return got }
  const work = of([...WORKERS, 'main.ts'].map((f) => src + f)), roots = BOOT.map((f) => src + f)
  // The helper of every import() is in the entry, whose name covers the table in it.
  return (opens = new Set([...of(roots)].filter((id) => !work.has(id) && !roots.includes(id) && !id.startsWith('\0vite/'))))
}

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
  // What one file lends another has one name in both (SRV-104.39).
  // Which file is which stands in index.html alone: one that changes is fetched anew by itself (SRV-100).
  // What of the film library nothing here can reach is left out (SRV-100).
  plugins: [trimPlugin(), workerPlugin(), iconPlugin(), textPlugin(), cutPlugin(), hoverPlugin(), chunkPlugin(), namesPlugin(), mapPlugin(), swPlugin(), cspPlugin()],
  esbuild: { jsx: 'automatic', jsxImportSource: 'preact' },
  build: {
    target: 'es2022',
    // terser and not esbuild: 37 KB less of 1,686 gzipped, 3 of them in the first load, for a build of 36 s in place of 17 (SRV-96).
    // inline: 1: a function that has arguments is not written into where it is called; so written, it packs worse, 0.8 KB of it (SRV-96).
    minify: 'terser', terserOptions: { ecma: 2020, compress: { passes: 2, inline: 1 } },
    // -webkit-user-select, and -webkit-backdrop-filter for Safari 17, wherever the plain one stands (WEB-234).
    cssTarget: ['chrome111', 'safari17'],
    // Keep the entry chunk free of the modulepreload polyfill: the critical path is small
    // and every lazy chunk is fetched on idle by main.ts anyway.
    modulePreload: { polyfill: false },
    // What keeps two videos together, apart from the player: a clip of two laps is made with the one and without the other (WEB-267).
    // A chunk names what it uses itself, and not all that brings with it as well (SRV-89): Rollup's way to have those come sooner, 6,000 names, 81 KB of
    // the page gzipped. Here they come at once anyway: index.html names the first page's, chunk-plugin.mjs asks for each later one's.
    // What every page opens with is one file, Preact in it (`opening`); parts of 170 to 570 bytes by themselves had cost more in names than they were (SRV-94, SRV-103, SRV-105).
    // mediabunny by its name: the service worker may do without it (sw-plugin.mjs).
    // Of a file that is asked for by import() and is there anyway Vite says so, with all who name it: 40 KB of words for what is meant (`opening`).
    rollupOptions: { onwarn: (w, say) => { if (w.plugin !== 'vite:reporter') say(w) }, output: { ...names, chunkFileNames, hoistTransitiveImports: false, manualChunks: (id, { getModuleInfo }) => (/\/compare\/(elementEngine|pictureAlign)\.ts$/.test(id) ? 'elementEngine' : id.includes('/mediabunny/') ? 'mediabunny.worker' : opening(getModuleInfo).has(id) ? 'page' : undefined), onlyExplicitManualChunks: true } },
  },
  // The scan worker imports modules; an ES-module worker keeps its chunks shared and small.
  worker: { format: 'es', rollupOptions: { output: names } },
  server: { headers: isolation },
  preview: { headers: isolation },
})
