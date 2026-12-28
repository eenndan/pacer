// HTTP/2 before a local server (SRV-99), as Cloudflare speaks it and `wrangler dev` does not: a page of a hundred and fifty small files waited three seconds for them by six at a time, and that is of the
// machine it was measured on. With a certificate of its own for a day, which Chrome is told not to look at (`FLAGS`). What a socket is opened for (live) goes through as it is.
// Its end of the line is no socket of its own: a system holds megabytes on the way between two programs, and each press stood in line behind twelve seconds of film that no real line has in it.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import http from 'node:http'
import { createSecureServer } from 'node:http2'
import { connect } from 'node:net'
import { duplexPair } from 'node:stream'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const FLAGS = ['--ignore-certificate-errors']
export async function front(target) {
  const to = new URL(target), dir = mkdtempSync(join(tmpdir(), 'pacer-front-')), agent = new http.Agent({ keepAlive: true, maxSockets: 64 })
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost', '-keyout', join(dir, 'k'), '-out', join(dir, 'c')], { stdio: 'ignore' })
  const server = createSecureServer({ key: readFileSync(join(dir, 'k')), cert: readFileSync(join(dir, 'c')), allowHTTP1: true })
  rmSync(dir, { recursive: true, force: true })
  // The server holds an origin against the host it was asked by.
  const as = (h) => ({ ...Object.fromEntries(Object.entries(h).filter(([k]) => !k.startsWith(':'))), host: to.host, ...(h.origin ? { origin: to.origin } : {}) })
  server.on('request', (q, r) => {
    const ask = http.request({ host: to.hostname, port: to.port, method: q.method, path: q.url, headers: as(q.headers), agent }, (a) => {
      const { connection: _, 'keep-alive': __, 'transfer-encoding': ___, ...head } = a.headers
      r.writeHead(a.statusCode, head); a.pipe(r)
    })
    ask.on('error', () => { try { r.writeHead(502).end() } catch { r.destroy?.() } })
    r.on('close', () => ask.destroy()); q.pipe(ask)
  })
  server.on('upgrade', (q, s, first) => {
    const up = connect(to.port, to.hostname, () => { up.write(`${q.method} ${q.url} HTTP/1.1\r\n${Object.entries(as(q.headers)).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`); if (first.length) up.write(first); up.pipe(s); s.pipe(up) })
    up.on('error', () => s.destroy()); s.on('error', () => up.destroy())
  })
  server.on('sessionError', () => {})
  return { into: () => { const [ours, theirs] = duplexPair({ highWaterMark: 16 * 1024 }); server.emit('connection', theirs); return ours } }
}
