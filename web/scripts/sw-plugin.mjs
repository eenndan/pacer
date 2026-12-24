// Writes dist/sw.js at build end (WEB-21): src/sw.js with its precache manifest injected —
// every emitted file (index.html, the JS/CSS chunks, the workers, core.wasm) with a content
// hash — and a cache name derived from the manifest's own hash, so any change to any file is a
// new cache and a new service worker. No Workbox, no dependency.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

// Never precached: the service worker itself, Cloudflare's header rules, and the demo's video (WEB-176), 2 MB for whoever opens
// the demo and nobody else (without a connection the demo has its drawn view).
const SKIP = /^(sw\.js|_headers|assets\/demo-.*\.mp4)$/
// The file whose name is the same in every build, though the page's code and it belong together (WEB-158): asked for by its hash.
const NAMED = 'core.wasm'
const versioned = (dir) => `${NAMED}?v=${sha(readFileSync(join(dir, NAMED))).slice(0, 8)}`
// Precached after the rest, and allowed to fail at install: the export and proxy workers
// and mediabunny, heavy and both optional to the journey, and the installed app's icons (WEB-127).
const LATE = /^assets\/(media|export|proxy|mediabunny)\.worker-|^icons\//

const sha = (b) => createHash('sha256').update(b).digest('hex')

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

export function precacheManifest(dist) {
  return walk(dist)
    .map((p) => relative(dist, p).split(sep).join('/'))
    .filter((f) => !SKIP.test(f) && !f.endsWith('.map'))
    .sort()
    .map((f) => ({
      // index.html is served (and cached) as the scope URL itself: see src/sw.js.
      url: f === 'index.html' ? './' : f === NAMED ? versioned(dist) : f,
      hash: sha(readFileSync(join(dist, f))).slice(0, 16),
      ...(LATE.test(f) ? { late: true } : {}),
    }))
}

export function swPlugin() {
  let outDir = 'dist'
  let root = process.cwd()
  let built = false
  return {
    name: 'pacer-sw',
    // Not in dev, where nothing is kept.
    config: (_, { command }) => ({ define: { __CORE__: JSON.stringify(command === 'build' ? versioned(join(process.cwd(), 'public')) : NAMED) } }),
    configResolved(c) {
      root = c.root
      built = c.command === 'build'
      outDir = join(c.root, c.build.outDir)
    },
    // closeBundle runs after the chunks are written and public/ (core.wasm) is copied.
    closeBundle() {
      if (!built) return
      const manifest = precacheManifest(outDir)
      const cache = `pacer-${sha(JSON.stringify(manifest)).slice(0, 12)}`
      const src = readFileSync(join(root, 'src/sw.js'), 'utf8')
      const out = src
        .replace('self.__PACER_MANIFEST__', JSON.stringify(manifest))
        .replace('self.__PACER_CACHE__', JSON.stringify(cache))
      if (out.includes('__PACER_')) throw new Error('sw-plugin: a placeholder was not replaced')
      writeFileSync(join(outDir, 'sw.js'), out)
      const bytes = manifest.reduce((s, e) => s + statSync(join(outDir, e.url === './' ? 'index.html' : e.url.split('?')[0])).size, 0)
      console.log(`sw.js: ${manifest.length} files precached, ${(bytes / 1024).toFixed(1)} KB, cache ${cache}`)
    },
  }
}
