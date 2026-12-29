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
/** `said`: of each answer, its address, when it was asked for and how much came: a worker's and the service worker's too, which no page is told of (SRV-96). */
export async function front(target, said) {
  const to = new URL(target), dir = mkdtempSync(join(tmpdir(), 'pacer-front-')), agent = new http.Agent({ keepAlive: true, maxSockets: 64 })
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost', '-keyout', join(dir, 'k'), '-out', join(dir, 'c')], { stdio: 'ignore' })
  const server = createSecureServer({ key: readFileSync(join(dir, 'k')), cert: readFileSync(join(dir, 'c')), allowHTTP1: true })
  // This one certificate taken for good, and not any with its error overlooked (`FLAGS`): of a page with such an error Chrome keeps nothing, and what had been fetched ahead was fetched again (SRV-96).
  const key = execFileSync('sh', ['-c', `openssl x509 -in ${join(dir, 'c')} -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | openssl enc -base64`]).toString().trim()
  rmSync(dir, { recursive: true, force: true })
  // The server holds an origin against the host it was asked by.
  const as = (h) => ({ ...Object.fromEntries(Object.entries(h).filter(([k]) => !k.startsWith(':'))), host: to.host, ...(h.origin ? { origin: to.origin } : {}) })
  server.on('request', (q, r) => {
    const from = Date.now()
    const ask = http.request({ host: to.hostname, port: to.port, method: q.method, path: q.url, headers: as(q.headers), agent }, (a) => {
      const { connection: _, 'keep-alive': __, 'transfer-encoding': ___, ...head } = a.headers
      r.writeHead(a.statusCode, head); a.pipe(r)
      if (said) { let n = 0; a.on('data', (b) => (n += b.length)); r.on('close', () => said({ url: q.url.slice(1), from, to: Date.now(), kb: n / 1024, sw: q.headers['sec-fetch-dest'] === 'empty' })) }
    })
    ask.on('error', () => { try { r.writeHead(502).end() } catch { r.destroy?.() } })
    r.on('close', () => ask.destroy()); q.pipe(ask)
  })
  server.on('upgrade', (q, s, first) => {
    const up = connect(to.port, to.hostname, () => { up.write(`${q.method} ${q.url} HTTP/1.1\r\n${Object.entries(as(q.headers)).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`); if (first.length) up.write(first); up.pipe(s); s.pipe(up) })
    up.on('error', () => s.destroy()); s.on('error', () => up.destroy())
  })
  server.on('sessionError', () => {})
  return { flags: [`--ignore-certificate-errors-spki-list=${key}`], into: () => { const [ours, theirs] = duplexPair({ highWaterMark: 16 * 1024 }); server.emit('connection', theirs); return ours } }
}
