// Whether two servers answer the same, byte for byte, to every kind of reader (SRV-99): for a change that is to make a question cheaper and nothing else. The old code and the new, each on its own copy of one store (many.mjs).
//   node scripts/same.mjs http://127.0.0.1:<old> http://127.0.0.1:<new> [handles, a comma between; "-": nobody] [laps, 3000]
// Asked: some thousand laps drawn from all, as lists have them and some by themselves, and every question of the pages (asked.mjs). Each reader once more as others see their page (`x-as`). Says what differs, and what each statement took on either side.
import { asked } from './asked.mjs'

const [old, now, handles = 'many_7,many_1,many_2900,-', many = '3000'] = process.argv.slice(2)
if (!now) { console.error('Say which two servers: http://127.0.0.1:<old> http://127.0.0.1:<new>'); process.exit(2) }
const json = { 'Content-Type': 'application/json' }
/** Somebody, at one of the two. Each has addresses of its own, so that no limit is met. */
async function reader(base, handle) {
  let cookie = ''
  const go = async (path, a, more = {}) => { const r = await fetch(`${base}/api/${path}`, { method: 'POST', headers: { ...json, Origin: base, Cookie: cookie, 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250)).join('.')}`, ...more }, body: JSON.stringify(Object.fromEntries(a.flatMap((v, i) => (v === undefined ? [] : [[i, v]])))) }); return { r, text: await r.text(), cost: JSON.parse(r.headers.get('x-cost') ?? '[]') } }
  if (handle) cookie = (await go('more/account/local', [handle])).r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
  return go
}
const db = async (base, sql) => { const at = `${base}/cdn-cgi/local/explorer/api/d1/database`, id = (await (await fetch(at)).json()).result[0].uuid, r = await (await fetch(`${at}/${id}/raw`, { method: 'POST', headers: json, body: JSON.stringify({ sql }) })).json(); if (!r.success) throw new Error(r.errors[0].message); return r.result[0].results.rows }
const took = [new Map(), new Map()], DRESS = /^\s*SELECT l\.\*, /, UNSEEN = /^\s*SELECT (l\.id, CASE WHEN l\.comments|q\.value ->> 0 AS id, CASE WHEN \(q\.value ->> 1\)) = 0/
/** Without what is another at every asking: by which turn a page's own things are known (drawn by chance as somebody signs in), and the moment up to which it has heard. */
const plain = (t) => t.replace(/"v":"[0-9a-f.]+"/g, '"v":"…"').replace(/"from":"W[\w=]+"/g, '"from":"…"')
let n = 0, bad = 0, laps = 0, dear = 0, valued = 0
/** Those that were the same only when asked again, by question. */
const again = new Map()
const late = []
const same = async (who, two, path, a, more, last = false) => {
  // One after the other, the first in turns: beside each other they take each other's time.
  const at = [], order = (last ? n : n++) % 2 ? [0, 1] : [1, 0]
  // Too many in one minute: the next is waited for.
  const both = async () => { for (let k = 0; k < 3; k++) { for (const i of order) at[i] = await two[i](path, a, more); if (at.every((x) => x.r.status !== 503)) return; await new Promise((ok) => setTimeout(ok, 6e4 - (Date.now() % 6e4) + 500)) } }
  await both()
  for (const i of [0, 1]) for (const [rows, , ms, text] of at[i].cost) { const k = DRESS.test(text) || UNSEEN.test(text) ? 'dressing laps' : 'the rest', t = took[i].get(k) ?? [0, 0, 0]; took[i].set(k, [t[0] + 1, t[1] + ms, t[2] + rows]) }
  // How far apart two laps are is worked out a few at a time, for whoever asks: both come to the same in the end, and what is truly other stays so.
  if (plain(at[0].text) !== plain(at[1].text)) again.set(path, (again.get(path) ?? 0) + 1)
  for (let k = 0; k < 40 && plain(at[0].text) !== plain(at[1].text); k++) { await new Promise((ok) => setTimeout(ok, 300)); await both() }
  // On a busy machine that takes longer than this waits: asked once more when all is over, before it is said to be another.
  if (!last && plain(at[0].text) !== plain(at[1].text)) { late.push([who, two, path, a, more]); return at[0].r.ok ? JSON.parse(at[0].text).value : null }
  if (plain(at[0].text) !== plain(at[1].text)) { bad++; let i = 0; while (at[0].text[i] === at[1].text[i]) i++; if (bad < 20) console.log(`OTHER ${who} ${path} ${JSON.stringify(a).slice(0, 100)}\n   ${at[0].text.slice(Math.max(0, i - 80), i + 120)}\n   ${at[1].text.slice(Math.max(0, i - 80), i + 120)}`) }
  if (at[0].r.status === 503) { dear++; console.log(`     ${who} ${path}: ${at[0].text.slice(0, 160)}`) }
  if (at[0].r.ok && !last) valued++
  if (at.some((x) => x.r.status === 500)) { bad++; console.log(`OTHER ${who} ${path} ${JSON.stringify(a).slice(0, 100)}: it broke, ${at.map((x) => x.r.status).join(' and ')}`) }
  return at[0].r.ok ? JSON.parse(at[0].text).value : null
}
const step = Math.max(1, Math.floor((await db(old, 'SELECT COUNT(*) FROM laps'))[0][0] / +many)), ids = (await db(old, `SELECT id FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY rowid) AS n FROM laps) WHERE n % ${step} = 0
  UNION SELECT id FROM (SELECT id FROM laps ORDER BY comments DESC LIMIT 60) UNION SELECT id FROM (SELECT id FROM laps WHERE hidden_at IS NOT NULL OR gone_at IS NOT NULL OR kept_by IS NOT NULL OR demo <> 0 ORDER BY id LIMIT 600) UNION SELECT id FROM (SELECT l.id FROM users u JOIN laps l ON l.author_id = u.id WHERE u.banned_at IS NOT NULL ORDER BY l.id LIMIT 600)`)).map((r) => r[0])
for (const h of handles.split(',')) {
  const handle = h === '-' ? undefined : h, two = [await reader(old, handle), await reader(now, handle)], from = [n, bad], me = handle && handle.replace('_', '-')
  // Theirs, of whatever kind, and of whom they follow or have blocked.
  const own = me ? (await db(old, `SELECT id FROM (SELECT id FROM laps WHERE author_id = '${me}' OR kept_by = '${me}' ORDER BY id LIMIT 300) UNION SELECT id FROM (SELECT l.id FROM ties t JOIN laps l ON l.author_id IN (t.by_id, t.to_id) WHERE t.kind IN ('follow', 'block') AND '${me}' IN (t.by_id, t.to_id) AND l.author_id <> '${me}' ORDER BY t.kind, l.visibility = 'public', l.id LIMIT 900)`)).map((r) => r[0]) : [], all = [...new Set([...ids, ...own])]
  for (const as of [undefined, ...(handle ? ['follower', 'anybody'] : [])]) {
    const more = as && { 'x-as': as }, who = `${h}${as ? ` as ${as}` : ''}`
    let seen = 0
    for (let i = 0; i < all.length; i += 100) seen += (await same(who, two, 'more/circle/lapsOf', [all.slice(i, i + 100)], more))?.length ?? 0
    for (let i = 0; i < all.length; i += 23) await same(who, two, 'social/post', [all[i]], more)
    laps += seen
    if (seen < 100) { bad++; console.log(`OTHER ${who}: ${seen} laps seen, which proves nothing`) }
    console.log(`     ${who}: ${seen} of ${all.length} laps seen, ${bad - from[1]} others so far`)
  }
  const get = async (path, ...a) => JSON.parse((await two[0](path, a)).text).value, track = 'many-1', board = await get('social/leaderboard', track), cls = { vehicleClass: board[0].post.vehicleClass }, [first, second] = board.filter((e) => e.post.vehicleClass === cls.vehicleClass).map((e) => e.post)
  const mine = handle ? (await get('social/userLaps', handle)).items[0]?.id : undefined, ASKED = asked({ HANDLE: handle ?? 'many_7', track, cls, first, second, analysis: (await get('community/analyses/analyses', {})).items[0].id, thread: 'many-1', page2: (await get('social/feed')).next, ...(mine ? { mine } : {}) })
  for (const as of [undefined, ...(handle ? ['follower', 'anybody'] : [])]) for (const l of Object.values(ASKED)) for (const [path, ...a] of l) await same(`${h}${as ? ` as ${as}` : ''}`, two, path, a, as && { 'x-as': as })
  console.log(`${bad === from[1] ? 'ok  ' : 'FAIL'} ${h}: ${n - from[0]} questions, ${bad - from[1]} answered otherwise${late.some((x) => x[0] === h || x[0].startsWith(`${h} `)) ? ', and some to be asked once more' : ''}`)
}
if (late.length) console.log(`     ${late.length} that differed are asked once more, and only what still does is told below: ${[...new Set(late.map(([who, , path]) => `${who} ${path}`))].slice(0, 12).join(', ')}`)
for (const x of late) await same(...x, true)
for (const k of ['dressing laps', 'the rest']) { const [a, b] = took.map((t) => t.get(k) ?? [0, 0, 0]); console.log(`     ${k}: ${a[0]} statements, ${a[1].toFixed(0)} ms, ${a[2]} rows; now ${b[0]}, ${b[1].toFixed(0)} ms, ${b[2]} rows (${(100 * (b[1] / a[1] - 1)).toFixed(0)} % time, ${(100 * (b[2] / a[2] - 1)).toFixed(0)} % rows)`) }
if (dear) { bad++; console.log(`OTHER ${dear} were refused as too many: what they answer is not known`) }
if (again.size) console.log(`     the same only when asked again: ${[...again].map(([p, k]) => `${p} ${k}`).join(', ')}`)
console.log(`${bad ? 'FAIL' : 'ok  '} ${n} questions to each, ${valued} with an answer and the rest refused alike, ${laps} laps seen, ${bad} otherwise`)
process.exit(bad ? 1 : 0)
