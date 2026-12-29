// Builds and starts the reference server (WEB-146): for `npm run reference` (run.mjs) and for the contract suite
// (../social-contract.mjs). Everything it makes is in the directory it is given; nothing of it is in dist/.

import { fork } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const web = fileURLToPath(new URL('../..', import.meta.url)), here = join(web, 'scripts/reference')
/** Modules of src/, by what stands in their place. */
const instead = (map) => {
  const to = new Map(Object.entries(map).map(([a, b]) => [join(web, 'src', a), join(here, b)]))
  return {
    name: 'pacer-reference', enforce: 'pre',
    async resolveId(id, from) {
      // What stands in for a module may still use the real one.
      if (!from || from.startsWith(here) || !id.startsWith('.')) return null
      return to.get((await this.resolve(id, from, { skipSelf: true }))?.id) ?? null
    },
  }
}

/** The app, its `api` the client of the server. */
export const buildApp = (outDir) => build({ root: web, configFile: join(web, 'vite.config.ts'), logLevel: 'error', plugins: [instead({ 'social/api.ts': 'api.ts' })], build: { outDir: relative(web, outDir), emptyOutDir: true, reportCompressedSize: false } })   // relative: sw-plugin.mjs joins it to the root

export const buildServer = (outDir) => build({
  root: web, configFile: false, logLevel: 'error', publicDir: false, esbuild: { jsx: 'automatic', jsxImportSource: 'preact' }, ssr: { noExternal: true },
  plugins: [instead({ 'store/db.ts': 'store.ts', 'social/clipStore.ts': 'files.ts', 'social/api.ts': 'stubs.ts', 'social/kept.ts': 'stubs.ts', 'social/ui.tsx': 'stubs.ts', 'social/sampleClip.ts': 'stubs.ts' })],
  build: { ssr: true, target: 'node22', outDir, emptyOutDir: true, minify: false, rollupOptions: { input: join(here, 'server.ts'), output: { entryFileNames: 'server.mjs', chunkFileNames: '[name].mjs' } } },
})

/** A server of its own, with a store of its own under `tmp`, that hands out the page in `site`. */
export async function start({ code, site, tmp, test = false }) {
  const child = fork(join(code, 'server.mjs'), ['--serve', site, ...(test ? ['--test'] : [])], {
    env: { ...process.env, PACER_REFERENCE_DIR: mkdtempSync(join(tmp, 'store-')) }, execArgv: ['--disable-warning=ExperimentalWarning'], stdio: ['ignore', 'inherit', 'inherit', 'ipc'] })
  const gone = new Promise((ok) => child.once('exit', ok))
  const url = await Promise.race([new Promise((ok) => child.once('message', (m) => ok(m.url))), gone.then((c) => { throw new Error(`the reference server ended with ${c}`) })])
  return { url, stop: async () => { child.kill(); await gone } }
}
