// A Saturday evening on a full store (scripts/many.mjs --city), SRV-99: the largest club is told at once who comes tomorrow, some of its members have its page open and hear of it, two hundred answer within
// two minutes, films go up and other people visit beside it. What gives way first, by what each question takes of the database, which does one thing at a time.
//   PACER_SERVER=http://127.0.0.1:<port> node scripts/evening.mjs [pages open, 60] [answers, 200] [seconds, 120] [visitors beside it, 6] [films beside it, 3]
import { as } from './client.mjs'
import { mp4 } from './files.mjs'

if (!process.env.PACER_SERVER) { console.error('Say which server: PACER_SERVER=http://127.0.0.1:<port>'); process.exit(1) }
const [open = 60, answers = 200, seconds = 120, visitors = 6, films = 3] = process.argv.slice(2).map(Number), BASE = process.env.PACER_SERVER, club = 'many-club-1', said = new Map(), end = { at: Infinity }, times = (n, f) => Array.from({ length: n }, (_, i) => f(i)), rest = (ms) => new Promise((r) => setTimeout(r, ms))
async function ask(who, path, ...a) {
  const t = performance.now(), r = await who.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-lines': '1' }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) }), text = await r.text(), ms = performance.now() - t
  const s = said.get(path) ?? { n: 0, bad: 0, no: 0, ms: [], db: 0, rows: 0 }
  said.set(path, s); s.n++; s.ms.push(ms); for (const [rows, , db] of JSON.parse(r.headers.get('x-cost') ?? '[]')) { s.rows += rows; s.db += db }
  if (r.status >= 500) { s.bad++; if (s.bad === 1) console.log(`     ${r.status} ${path}: ${text.slice(0, 160)}`) } else if (!r.ok) { s.no++; if (s.no === 1) console.log(`     ${r.status} ${path}: ${text.slice(0, 160)}`) }
  return r.ok ? JSON.parse(text).value : null
}
const members = (await (await as('many_7')).ask('more/clubs/people', club)).map((u) => u.handle), made = (await (await as('many_7')).ask('more/clubs/posts', club)).items[0].by.handle, boss = await as(made), people = [], others = members.filter((h) => h !== made).slice(-visitors)
const them = members.filter((h) => h !== made).slice(0, Math.max(open, answers))
for (let i = 0; i < them.length; i += 10) people.push(...await Promise.all(them.slice(i, i + 10).map((h) => as(h))))

// A page of the club that is open, as it is in a browser: of what it hears it asks again, and while that is on its way once more at the most.
let heard = 0
const pages = await Promise.all(people.slice(0, open).map(async (who) => {
  const ws = new WebSocket(`${BASE.replace('http', 'ws')}/api/live`, { headers: { Cookie: who.cookie(), Origin: BASE } }), on = { posts: false, dot: false }, again = {}
  const now = async (what, f) => { if (on[what]) { again[what] = true; return } on[what] = true; try { do { again[what] = false; await f() } while (again[what] && performance.now() < end.at) } finally { on[what] = false } }
  ws.onmessage = (e) => { const m = JSON.parse(e.data); heard++; if (m.names?.includes('club-posts')) void now('posts', () => ask(who, 'more/clubs/posts', club)); if (m.names?.includes('activity')) void now('dot', async () => { await ask(who, 'social/unread'); await ask(who, 'social/activity', null) }) }
  await new Promise((r) => { ws.onopen = r; ws.onerror = () => { console.log('     a page hears nothing'); r() } })
  return ws
}))
const from = performance.now(), took = () => ((performance.now() - from) / 1000).toFixed(1)
end.at = from + seconds * 1000
const beside = [
  // Somebody who looks around: what Home, a lap and the club's page ask most.
  ...times(visitors, async (i) => { const who = await as(others[i % others.length]); while (performance.now() < end.at) { const f = await ask(who, 'social/feed', null, { sort: 'newest' }), l = f?.items[i % 8]; await Promise.all([ask(who, 'more/boards/meet'), ask(who, 'community/stories/rings'), ask(who, 'more/circle/lapsAt', { boards: 8 }), ...(l ? [ask(who, 'social/post', l.id), ask(who, 'social/recordBook', l.track.id)] : [])]); await Promise.all([ask(who, 'more/clubs/top', club), ask(who, 'more/clubs/posts', club), ask(who, 'social/feed', null, { clubId: club })]); await rest(1500) } }),
  ...times(films, async (i) => { const who = await as(`many_${5000 + i * 37}`), b = Buffer.concat([mp4({ s: 60 }), Buffer.alloc(4e6)]); while (performance.now() < end.at) { const t = performance.now(), s = said.get('a film goes up') ?? { n: 0, bad: 0, no: 0, ms: [], db: 0, rows: 0 }; said.set('a film goes up', s); s.n++; try { await who.put(b) } catch { s.no++ } s.ms.push(performance.now() - t); await rest(4000) } }),
]
const post = await ask(boss, 'more/clubs/tell', club, { text: 'Who comes tomorrow?', on: new Date(Date.now() + 864e5).toISOString().slice(0, 10), at: '09:30' }, `evening-${Date.now().toString(36)}`)
if (!post) { console.error('The club was not told.'); process.exit(1) }
console.log(`     told ${members.length} drivers, ${took()} s`)
// Most answer soon, and fewer and fewer after that.
await Promise.all([...times(answers, async (i) => { await rest(seconds * 1000 * (i / answers) ** 1.7); await ask(people[i % people.length], 'more/clubs/answer', post.id, i % 5 ? { yes: i % 4 > 0 } : { yes: true, text: 'With a van' }) }), ...beside])
await rest(1500)
const all = (performance.now() - from) / 1000, sum = (k) => [...said.values()].reduce((n, s) => n + s[k], 0), at = (l, q) => [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * q))], is = await boss.ask('more/clubs/posts', club), mine = is.items.find((p) => p.id === post.id)
console.log(`${open} pages open, ${answers} answers in ${seconds} s, ${visitors} visitors, ${films} films: ${sum('n')} asked in ${all.toFixed(0)} s, ${heard} times a page heard of something, ${sum('bad')} failed, ${sum('no')} refused`)
console.log(`the database: ${(sum('db') / all / 10).toFixed(0)} % of its time, ${(sum('rows') / 1e6).toFixed(1)} million rows; counted ${mine.of} answers of ${Math.min(answers, people.length)}`)
console.log('  of its time   asked   db ms    rows   half in ms   19 of 20')
for (const [p, s] of [...said].sort((a, b) => b[1].db - a[1].db).slice(0, 14)) console.log(`${((100 * s.db) / sum('db')).toFixed(1).padStart(10)} % ${String(s.n).padStart(7)} ${(s.db / s.n).toFixed(1).padStart(7)} ${(s.rows / s.n).toFixed(0).padStart(7)} ${at(s.ms, 0.5).toFixed(0).padStart(12)} ${at(s.ms, 0.95).toFixed(0).padStart(10)}  ${p}`)
await boss.raw('more/clubs/dropPost', post.id)
for (const w of pages) w.close()
process.exit(sum('bad') || mine.of !== Math.min(answers, people.length) ? 1 : 0)
