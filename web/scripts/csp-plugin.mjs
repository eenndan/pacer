// The Content-Security-Policy (WEB-41): the page sends nothing anywhere, and the policy says so to
// the browser too — every fetch, worker, script and style from this origin only (plus the blob:
// URLs the video and the workers use, and the WASM compile). index.html has one inline <script>
// (the Recent list's space, before first paint) and one inline <style> (the drop screen): both
// are allowed by their sha256, computed here from the BUILT index.html, so an edit to either can
// never ship with a stale hash. Preact's style props go through the CSSOM, which style-src does not
// govern, so no 'unsafe-inline' is needed.
//
// One plugin, two places: at build end it writes the policy into dist/_headers (Cloudflare Pages)
// in place of the placeholder public/_headers carries; under `vite preview` it sends the same
// header, so the journeys run under it. The dev server sends none (Vite injects its own inline code).
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { mapOf } from './map-plugin.mjs'

const PLACEHOLDER = '__PACER_CSP__'

const hashes = (html, tag) =>
  [...html.matchAll(new RegExp(`<${tag}(?![^>]*\\bsrc=)[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))]
    .map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`)

/** The policy for this index.html, and for the map of files that a script of it writes (map-plugin.mjs). */
export function contentSecurityPolicy(html) {
  const map = mapOf(html), scripts = hashes(html + (map ? `<script>${JSON.stringify(map)}</script>` : ''), 'script')
  return [
    "default-src 'self'",
    "connect-src 'self'",
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "img-src 'self' data: blob:",
    `script-src 'self' 'wasm-unsafe-eval' ${scripts.join(' ')}`.trim(),
    `style-src 'self' ${hashes(html, 'style').join(' ')}`.trim(),
    "object-src 'none'",
    "base-uri 'self'",
    // default-src says nothing of these two (WEB-152): no form is ever sent, and no other site may show the page in a frame of its
    // own, where a press on it could be meant for something else.
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ')
}

export function cspPlugin() {
  let outDir = 'dist'
  return {
    name: 'pacer-csp',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir)
    },
    closeBundle() {
      const headers = join(outDir, '_headers')
      if (!existsSync(headers)) return // a dev-page build without public/
      const csp = contentSecurityPolicy(readFileSync(join(outDir, 'index.html'), 'utf8'))
      const src = readFileSync(headers, 'utf8')
      if (!src.includes(PLACEHOLDER)) throw new Error('csp-plugin: no CSP placeholder in _headers')
      writeFileSync(headers, src.replace(PLACEHOLDER, csp))
    },
    configurePreviewServer(server) {
      const index = join(outDir, 'index.html')
      if (!existsSync(index)) return
      // Read again when the page is built again: a policy kept from the start refuses the new page's own style (WEB-265).
      let csp = '', builtAt = -1
      server.middlewares.use((_req, res, next) => {
        const at = statSync(index, { throwIfNoEntry: false })?.mtimeMs // none in the middle of a build: the last policy stays
        if (at !== undefined && at !== builtAt) { csp = contentSecurityPolicy(readFileSync(index, 'utf8')); builtAt = at }
        res.setHeader('Content-Security-Policy', csp)
        next()
      })
    },
  }
}
