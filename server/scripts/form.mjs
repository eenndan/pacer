// `npm run release -- form <name>`: the sheet of a release as one page to fill in, in the browser (SRV-102). On this machine alone, at an address with a word in it that nobody else has; each answer is looked at as it is given, and
// kept in .release/<name>.json. It asks for no secret, and sends nothing anywhere.
import { randomBytes } from 'node:crypto'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { answers, blank, COSTS, HOLDS, howOf, LATER, numberOf, SHEET, whenOf } from './sheet.mjs'

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/** Asked for only after a breakdown: folded away. */
const RARE = ['database', 'bucket']
const PARTS = [['send', 'For the first day', 'Nothing goes out without these.'], ['open', 'Before you let somebody in', 'It could go out without them, and should not.'], ['strangers', 'Before strangers come', 'Friends can come without them.'], ['wait', 'May wait', 'Each may stay empty; beside it stands what that costs.']]
const field = (k, q, a, list) => {
  const v = a[k] ?? q.start ?? null, n = q.choice && numberOf(list, q.choice), says = `aria-describedby="${k}-how ${k}-is"`
  return `<div class="q" data-k="${k}"><label for="${k}">${esc(q.what)}${n ? ` <small>(choice ${n})</small>` : ''}</label><p id="${k}-how">${esc(howOf(q))}</p>${q.pick ? `<select id="${k}" ${says}>${q.pick.some(([x]) => x === v) ? '' : '<option value="-" selected>Please choose</option>'}${q.pick.map(([x, t]) => `<option value="${esc(x)}"${x === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>` : `<input id="${k}" value="${esc(v)}" ${says} autocomplete="off" spellcheck="false"${q.number ? ' inputmode="numeric"' : ''}>`}<p class="is" id="${k}-is" aria-live="polite"></p></div>`
}
const STYLE = `:root { color-scheme: light dark; } body { margin: 0; font: 16px/1.5 system-ui, sans-serif; } main { max-width: 44rem; margin: 0 auto; padding: 20px 20px 160px; } html { scroll-padding: 20px 0 140px; } h1 { font-size: 1.5rem; margin-bottom: .2em; } h2 { margin: 2.2em 0 0; font-size: 1.2rem; } .q { margin: 18px 0; } .q[hidden] { display: none; } label { font-weight: 650; } label small { font-weight: 400; } .q p { margin: 2px 0 6px; opacity: .8; font-size: .92rem; } input, select { box-sizing: border-box; width: 100%; min-height: 44px; padding: 8px 12px; font: inherit; border: 1px solid #888; border-radius: 8px; background: Field; color: FieldText; } .q .is { margin: 4px 0 0; opacity: 1; } .bad .is { color: light-dark(#b3261e, #ff8a80); } .bad input { border-color: currentcolor; } .good .is { color: light-dark(#1b6e2c, #7ddc92); } summary { margin: 18px 0; cursor: pointer; font-weight: 650; } #sum { position: fixed; inset: auto 0 0; padding: 12px 20px; background: Canvas; border-top: 1px solid #888; } #sum p { max-width: 42.5rem; margin: 0 auto; }`
// What is typed is sent as one stops, and what the program thinks of it comes back: the rules are in one place, sheet.mjs.
const SCRIPT = `const todo = new Map(), of = (e) => e.closest('.q')
let t = 0, n = 0
const show = (r) => { for (const q of document.querySelectorAll('.q')) { const is = r.is[q.dataset.k]; q.hidden = is.off; q.className = 'q ' + is.how; q.querySelector('.is').textContent = is.says; const f = q.querySelector('input, select'), v = r.v[q.dataset.k]; if (f !== document.activeElement && !todo.has(q.dataset.k) && !(f.tagName === 'SELECT' && v === null)) f.value = v ?? '' } document.querySelector('#sum p').textContent = r.sum }
// Only what was changed here: the same sheet may be open twice.
const send = async () => { clearTimeout(t); const mine = ++n, went = [...todo]; todo.clear(); let r; try { r = await fetch(location.href, { method: 'POST', keepalive: true, body: JSON.stringify(Object.fromEntries(went)) }); if (!r.ok) throw 0; r = await r.json() } catch { for (const [k, v] of went) if (!todo.has(k)) todo.set(k, v); document.querySelector('#sum p').textContent = 'Not kept: what was started in the terminal is not there any more, or could not write the sheet. Start it again there, and open the address it prints. What you typed here since then does not come along: copy it first.'; return } if (mine === n) show(r) }
const typed = (e) => { if (e.target.value !== '-') todo.set(of(e.target).dataset.k, e.target.value) }
addEventListener('input', (e) => { typed(e); clearTimeout(t); t = setTimeout(send, 400) }); addEventListener('change', (e) => { typed(e); void send() }); addEventListener('pagehide', () => { if (todo.size) void send() }); addEventListener('focus', () => void send()); void send()`

/** As one means it: without what a browser puts before an address. */
const tidy = { host: (v) => { const h = v.replace(/^https?:\/\//i, '').replace(/\/$/, '').toLowerCase(); try { return /[^\x00-\x7f]/.test(h) ? new URL(`https://${h}`).hostname : h } catch { return h } }, mailFrom: (v) => v.toLowerCase(), databaseId: (v) => v.toLowerCase().replace(/["',]/g, ''), leastAge: (v) => v.replace(/["']/g, '') }
/** Of what was typed, what goes into the sheet. */
export function typed(all, was) {
  const a = { ...was }
  for (const [k, q] of Object.entries(SHEET)) if (typeof all[k] === 'string') { const v = (tidy[k] ?? ((x) => x))(all[k].trim().slice(0, 500)); a[k] = q.number ? (v === '' ? null : /^\d+$/.test(v) ? Number(v) : v) : v }
  return a
}
export function judged(a) {
  const is = answers(a), left = new Map(Object.values(is).flat().map((x) => [x.k, x])), n = is.send.length + is.open.length, more = is.strangers.length, any = JSON.stringify(a) !== JSON.stringify(blank())
  const says = (k, q) => { const x = left.get(k); return !x ? `Good.${q.reads && a[k] ? ` It will read: \u201c${q.reads(a[k])}\u201d` : ''}${q.look && a[k] && q.look(a[k], a) ? ` But look: ${q.look(a[k], a)}` : ''}` : x.bad !== null ? `Not like this: ${x.why}.${['strangers', 'wait'].includes(q.when) && !/empty/.test(x.why) ? ' Or leave it empty: friends can come without it.' : ''}` : `Empty: ${q.empty}.` }
  return { v: Object.fromEntries(Object.keys(SHEET).map((k) => [k, a[k] ?? null])), is: Object.fromEntries(Object.entries(SHEET).map(([k, q]) => { const x = left.get(k), off = !!q.need && !q.need(a); return [k, { off, how: !x ? 'good' : x.bad !== null ? 'bad' : '', says: off ? '' : says(k, q) }] })),
    sum: `${any ? 'Kept. ' : ''}${n ? `${n} to answer before somebody comes in${more ? `, and ${more} more before strangers do` : ''}. You can close this page and open it again.` : more ? `All is answered for people you know. ${more} more before strangers come. Close this page and go on in the terminal.` : 'All is answered. Close this page and go on in the terminal.'}` }
}
export function form(name, file, say = console.log) {
  const word = randomBytes(12).toString('hex'), read = () => ({ ...blank(), ...JSON.parse(readFileSync(file, 'utf8')) })
  return new Promise((over) => {
    const server = createServer(async (req, res) => {
      const at = `127.0.0.1:${server.address().port}`, head = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'" }
      // Another page in the same browser can ask this address too: it does not know the word, and says where it is from.
      if (req.headers.host !== at || req.url !== `/${word}` || (req.method === 'POST' && req.headers.origin !== `http://${at}`)) { res.writeHead(404, head); return res.end() }
      if (req.method === 'POST') {
        let body = ''; for await (const b of req) if ((body += b).length > 50_000) { res.writeHead(413, head); return res.end() }
        try { const a = typed(JSON.parse(body), read()); writeFileSync(`${file}.new`, `${JSON.stringify(a, null, 2)}\n`); renameSync(`${file}.new`, file); const say_ = JSON.stringify(judged(a)); res.writeHead(200, { ...head, 'Content-Type': 'application/json' }); res.end(say_) } catch (e) { say(`Not kept: ${e.message}`); res.writeHead(400, head); res.end() }
        return
      }
      let a; try { a = read() } catch (e) { res.writeHead(500, { ...head, 'Content-Type': 'text/plain; charset=utf-8' }); return res.end(`${file} cannot be read: ${e.message}`) }
      const list = readFileSync(new URL('../../docs/OWNER-CHOICES.md', import.meta.url), 'utf8'), by = (x) => Object.entries(x).map(([t, y]) => [numberOf(list, t), t, y]).filter(([n]) => n).sort((x, y) => x[0] - y[0])
      res.writeHead(200, { ...head, 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Opening ${esc(name)}</title><style>${STYLE}</style></head><body><main><h1>Opening ${esc(name)}</h1><p>What is yours to decide or to look up before Pacer goes out. Each answer is kept as you type, in ${esc(file)} on this machine, and sent nowhere. Passwords and secrets do not belong here.</p>${PARTS.map(([w, h, line]) => `<h2>${h}</h2><p>${line}</p>${Object.entries(SHEET).filter(([k, q]) => whenOf(k, a) === w && (k !== 'notices' || q.need()) && !RARE.includes(k)).map(([k, q]) => field(k, q, a, list)).join('')}`).join('')}<h2>Decided by saying nothing</h2><p>So it is today. To have it otherwise, say so before the first guest comes (docs/OWNER-CHOICES.md, by number).</p><ul>${by(HOLDS).map(([n, , x]) => `<li>${n}. ${esc(x)}.</li>`).join('')}</ul><details><summary>What can be decided at any time, and nothing is lost by it</summary><ul>${by(LATER).map(([n, t, x]) => `<li>${n}. ${esc(t)}: ${esc(x)}.</li>`).join('')}</ul></details><details><summary>After a breakdown (docs/DEPLOY.md, section 7)</summary>${RARE.map((k) => field(k, SHEET[k], a, list)).join('')}</details><h2>What it costs</h2><ul>${COSTS.map(([w, c]) => `<li><b>${esc(w)}</b>: ${esc(c)}.</li>`).join('')}</ul></main><div id="sum" role="status"><p>…</p></div><script>${SCRIPT}</script></body></html>`)
    })
    server.listen(0, '127.0.0.1', () => { const url = `http://127.0.0.1:${server.address().port}/${word}`; say(`Open this in your browser, and fill it in:\n\n  ${url}\n\nIt is kept as you type. When you are done: Ctrl+C here.`) })
    for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => { server.close(); server.closeAllConnections(); over() })
  })
}
