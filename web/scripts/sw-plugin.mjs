// Writes dist/sw.js at build end (WEB-21): src/sw.js with its precache manifest injected —
// every emitted file (index.html, the JS/CSS chunks, the workers, core.wasm) with a content
// hash — and a cache name derived from the manifest's own hash, so any change to any file is a
// new cache and a new service worker. No Workbox, no dependency.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

// Never precached: the service worker itself, Cloudflare's header rules.
const SKIP = new Set(['sw.js', '_headers'])
// Precached after the rest, and allowed to fail at install: the export and proxy workers
// (mediabunny), both heavy and both optional to the journey, and the installed app's icons (WEB-127).
const LATE = /^assets\/(export|proxy)\.worker-|^icons\//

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
    .filter((f) => !SKIP.has(f) && !f.endsWith('.map'))
    .sort()
    .map((f) => ({
      // index.html is served (and cached) as the scope URL itself: see src/sw.js.
      url: f === 'index.html' ? './' : f,
      hash: sha(readFileSync(join(dist, f))).slice(0, 16),
      ...(LATE.test(f) ? { late: true } : {}),
    }))
}

export function swPlugin() {
  let outDir = 'dist'
  let root = process.cwd()
  return {
    name: 'pacer-sw',
    apply: 'build',
    configResolved(c) {
      root = c.root
      outDir = join(c.root, c.build.outDir)
    },
    // closeBundle runs after the chunks are written and public/ (core.wasm) is copied.
    closeBundle() {
      const manifest = precacheManifest(outDir)
      const cache = `pacer-${sha(JSON.stringify(manifest)).slice(0, 12)}`
      const src = readFileSync(join(root, 'src/sw.js'), 'utf8')
      const out = src
        .replace('self.__PACER_MANIFEST__', JSON.stringify(manifest))
        .replace('self.__PACER_CACHE__', JSON.stringify(cache))
      if (out.includes('__PACER_')) throw new Error('sw-plugin: a placeholder was not replaced')
      writeFileSync(join(outDir, 'sw.js'), out)
      const bytes = manifest.reduce((s, e) => s + statSync(join(outDir, e.url === './' ? 'index.html' : e.url)).size, 0)
      console.log(`sw.js: ${manifest.length} files precached, ${(bytes / 1024).toFixed(1)} KB, cache ${cache}`)
    },
  }
}
