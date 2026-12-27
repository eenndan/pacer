// In place of Cloudflare's Turnstile, for trying (conditions.mjs, web/scripts/online/person.mjs): its script, its frame and its answer, as its pages describe them (read 2026-12-26). It has never been held against the real
// one. `say` changes what it answers; `asked` is what the server sent.
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'

export async function standin() {
  const it = { asked: [], given: new Map(), say: {}, down: false, url: '', close: () => server.close() }
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (b) => (body += b)).on('end', () => {
      const { pathname, searchParams } = new URL(req.url, 'http://x')
      if (pathname.endsWith('/api.js')) { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end(`window.turnstile = { render(at, o) { const f = document.createElement('iframe'); f.src = '${it.url}/frame?action=' + o.action + '&key=' + o.sitekey + '&host=' + location.hostname; f.title = 'Turnstile'; document.querySelector(at).append(f); addEventListener('message', (e) => { if (e.origin === '${it.url}') o.callback(e.data) }) } }; window[new URL(document.currentScript.src).searchParams.get('onload')]()`); return }
      if (pathname === '/frame') { const t = it.token({ hostname: searchParams.get('host'), action: searchParams.get('action') }); res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(`<body style="margin:0"><button style="width:300px;height:65px" onclick="parent.postMessage('${t}', '*')">I am a person</button>`); return }
      if (pathname.endsWith('/siteverify')) {
        if (it.down) { res.destroy(); return }
        const q = JSON.parse(body), is = it.given.get(q.response), wrong = q.secret !== 'made-up-secret'
        it.asked.push(q)
        it.given.delete(q.response)   // good once
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(is && !wrong ? { success: true, ...is, ...it.say } : { success: false, 'error-codes': [wrong ? 'invalid-input-secret' : 'invalid-input-response'] }))
        return
      }
      res.writeHead(404).end()
    })
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  it.url = `http://127.0.0.1:${server.address().port}`
  it.token = (is) => { const t = `t-${randomUUID()}`; it.given.set(t, is); return t }
  return it
}
export const TURNSTILE = (it) => ({ TURNSTILE_SITE_KEY: 'made-up-key', TURNSTILE_SECRET: 'made-up-secret', TURNSTILE_AT: it.url })
