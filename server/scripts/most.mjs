// `npm run most`: that no question comes to read more of the store than it did (SRV-99). In the small stores of the other checks a question that goes through everybody's laps reads as few rows as one that does not,
// and with 20,000 drivers it holds up all of them: "whom I follow, at this track" read 1.9 million before anybody looked. So a town is laid in, always the same (many.mjs), the server set on it, every question of the
// pages (asked.mjs) asked as one who follows hundreds, one who follows few and nobody, and what each reads is held against most.json: a fifth more, and it is red.
// And what one does (does.mjs), rows read and written, by who has many followers: only what is looked at was held here, and for a day a lap shared by somebody with followers at a busy track read 140 million rows, held up everybody
// for a minute and was refused, while all was green.
// Read less on purpose, or more for a reason: `npm run most -- --write`, and look at the difference. A question that is new has to stand in asked.mjs, or in NOT below with why it need not.
//   --state <folder>: a town laid in before, which is kept (`many.mjs` with the sizes below). --show: all of them, the most first.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { asked } from './asked.mjs'
import { does } from './does.mjs'
import { own } from './own.mjs'

const args = process.argv.slice(2), has = (a) => args.includes(a), of = (a) => (has(a) ? args[args.indexOf(a) + 1] : undefined), here = fileURLToPath(new URL('.', import.meta.url)), file = join(here, 'most.json')
const SIZE = ['--town', '--laps', '12000', '--people', '3100', '--tracks', '250'], READERS = { most: 'many_7', few: 'many_2900', nobody: undefined }, DOER = 'many_7'
/* What it does not see: a town has nothing in some tables (words in a day or a duel, highlights, what is laid by, reports, points on a corner), so a question that goes through all of one of those reads nothing here. */
/** A fifth more, and a few rows: what is counted from "now" is a little other every day. */
const may = (had, kind) => Math.round(had * 1.2 + (kind === 'wrote' ? 6 : 60))
/** So many more are shut out, and all of them are read no more often than that by all the questions together: before SRV-99 it was 782 times. */
const OUT = 1000, READ_OUT = 230
/** Questions no page asks as it opens, by why. */
const NOT = { 'a device where Pacer is closed, and the switch for it': /^more\/push\//, 'staff alone': /^more\/staff\//, 'a file, one\'s account, what one takes along': /^(social\/exportPost$|more\/(account|undo|requests|notices)\/)/ }
const top = (v) => Math.max(...Object.values(v).map((n) => +n || 0))
/** What only some have: a lap of their own, a review that waits, a day. */
const only = async (me, who) => { const l = async (p, ...a) => { const r = await me.raw(p, ...a); return r.value?.items ?? r.value ?? [] }, [mine] = who ? await l('social/userLaps', who) : [], [review] = await l('community/reviews/reviews', 'open'), [day] = await l('community/days/days', Array.from({ length: 31 }, (_, i) => new Date().setUTCHours(0, 0, 0, 0) - (29 - i) * 864e5)); return { ...(mine ? { mine: mine.id } : {}), ...(review ? { review: review.id } : {}), ...(day ? { day: day.id } : {}) } }
const src = readFileSync(join(here, '../src/methods.ts'), 'utf8').replace(/ as const/g, '').replace(/export const (\w+)/g, 'out.$1'), out = {}
new Function('out', src)(out)
const reads = [...Object.entries(out.SOCIAL).map(([m, k]) => [`social/${m}`, k]), ...[['community', out.COMMUNITY], ['more', out.MORE]].flatMap(([k, g]) => Object.entries(g).flatMap(([a, t]) => Object.entries(t).map(([m, how]) => [`${k}/${a}/${m}`, how])))].filter(([, how]) => how === 'reads').map(([p]) => p)

const laid = of('--state'), dir = laid ? null : mkdtempSync(join(tmpdir(), 'pacer-most-')), state = laid ?? join(dir, 'state'), from = performance.now(), took = () => `${((performance.now() - from) / 1000).toFixed(0)} s`
if (dir) { const r = spawnSync(process.execPath, [join(here, 'many.mjs'), ...SIZE, '--state', state], { stdio: ['ignore', 'ignore', 'inherit'] }); if (r.status) process.exit(r.status) }
console.log(`     the town is there, ${took()}`)
const server = await own(state)
let bad = 0
const now = {}
try {
  await server.start({ STAGE: 'local', mail: false }, ['--test-scheduled'])
  process.env.PACER_SERVER = `http://127.0.0.1:${server.port}`
  const { as, cron } = await import('./client.mjs?most')
  // What the clean-up has to do in a store just filled: names folded, lines measured.
  for (let i = 0; i < 3; i++) await cron()
  const at = `${process.env.PACER_SERVER}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid, db = async (sql) => { const r = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!r.success) throw new Error(r.errors[0].message); return r.result[0].results.rows }
  // In a store that is kept: what the run before used up of a day, and whom it told of a lap that is gone (three rows more are written for each of them when the next is told).
  if (laid) for (const t of ['limits', 'rung']) await db(`DELETE FROM ${t}`)
  console.log(`     and tidied, ${took()}`)
  const seen = new Set()
  for (const [kind, handle] of Object.entries(READERS)) {
    const me = await as(handle), track = 'many-1', board = await me.ask('social/leaderboard', track), cls = { vehicleClass: board[0].post.vehicleClass }, [first, second] = board.filter((e) => e.post.vehicleClass === cls.vehicleClass).map((e) => e.post)
    const page2 = (await me.ask('social/feed')).next, ASKED = asked({ HANDLE: handle ?? 'many_7', track, cls, first, second, analysis: (await me.ask('community/analyses/analyses', {})).items[0].id, thread: 'many-1', page2, ...(await only(me, handle)) })
    const count = async (path, a) => { const r = await me.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) }), text = await r.text(); if (r.status >= 500) { bad++; console.log(`FAIL ${kind} ${path} ${JSON.stringify(a).slice(0, 90)}: ${text.slice(0, 120)}`) } const cost = r.headers.get('x-cost')
      if (r.ok && !cost) { bad++; console.log(`FAIL ${kind} ${path}: an answer that does not say what it read`) }
      // One that is refused reads next to nothing: said as such, so that it is no figure, and none that is answered today comes to be refused unseen.
      return [r.ok ? JSON.parse(cost ?? '[]').reduce((n, x) => n + x[0], 0) : `refused, ${r.status}`, r.ok ? JSON.parse(text).value?.next : null] }
    for (const [page, all] of Object.entries(ASKED)) for (const [i, [path, ...a]] of all.entries()) { seen.add(path); const key = `${path} ${JSON.stringify(a).slice(1, -1).replace(page2, 'next').replace(/\[\d{13}[\d,]*\]/g, '[midnights]').replace(/\d{13}/g, 't').replace(/"d\d+"/, 'today').slice(0, 80)}`.trim(); if (path === 'community/puzzle/puzzle') await count(path, a)   // the first to ask on a new day works it out
      const [n, next] = await count(path, a)
      now[key] = { ...now[key], [kind]: n }
      // The page after it: "before that moment, or at it and…" was read from the beginning, 209,800 rows for the second page of everybody's comparisons.
      if (typeof next === 'string' && !a.some((x) => typeof x === 'string' && x.length > 12 && x === page2)) { const at = a.lastIndexOf(null), b = path === 'social/feed' ? [next, ...a.slice(1)] : at < 0 ? [...a, next] : a.map((x, i) => (i === at ? next : x)), more = `${key}, the next page`; now[more] = { ...now[more], [kind]: (await count(path, b))[0] } }
    }
    // The feed with every filter there is: the dearest of them.
    let most = 0
    const filters = [['trackId', track], ['vehicleClass', 'Junior'], ['conditions', 'Wet'], ['video', true], ['since', Date.now() - 7 * 864e5], ['sort', 'pace']]
    for (const whose of [{}, ...(handle ? [{ scope: 'following' }] : []), { clubId: 'many-club-1' }]) for (let b = 0; b < 1 << filters.length; b++) { const [n] = await count('social/feed', [null, { ...whose, ...Object.fromEntries(filters.filter((_, i) => b >> i & 1)) }]); if (typeof n === 'number') most = Math.max(most, n); else if (handle !== undefined && kind === 'most') { bad++; console.log(`FAIL a feed is ${n}`) } }
    const key = 'social/feed with any filters, the most'
    now[key] = { ...now[key], [kind]: most }
    // Whoever is shut out stays so, and there are more of them each year: every question went through all of them, some four times (SRV-99). With so many more, whom nobody ever saw, a page reads no more; what goes through them all
    // once, where all of them count, is no page's every visit. `grown`: how many times the whole of them is read by all the questions together.
    if (kind === 'few') {
      const all = async () => { let n = 0; for (const l of Object.values(ASKED)) for (const [path, ...a] of l) n += +(await count(path, a))[0] || 0; return n }, before = await all()
      const gone = () => db(`DELETE FROM users WHERE id LIKE 'most-out-%'`)
      await gone()   // of a run that broke off, in a store that is kept
      await db(`INSERT INTO users (id, handle, name, avatar_seed, created_at, banned_at) WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM s WHERE i < ${OUT}) SELECT 'most-out-' || i, 'zz_out_' || i, 'Zz Out', 1, 1, 1 FROM s`)
      const grown = (await all().finally(gone) - before) / OUT, is = grown <= READ_OUT
      if (!is) bad++
      console.log(`${is ? 'ok  ' : 'FAIL'} with ${OUT} more who are shut out: all of them read ${grown.toFixed(0)} times by all questions together, ${READ_OUT} at most`)
    }
  }
  // Last, for it changes the store. As who shares and is followed by hundreds, at the fullest track.
  const doer = Object.assign(await as(DOER), { handle: DOER }), gone = []
  await does(doer, async (name, path, ...a) => {
    const r = await doer.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(a.flatMap((v, i) => (v === undefined ? [] : [[i, v]])))) }), text = await r.text(), cost = JSON.parse(r.headers.get('x-cost') ?? '[]'), sum = (i) => cost.reduce((n, x) => n + x[i], 0)
    if (!r.ok) gone.push(`${name}: ${r.status} ${text.slice(0, 120)}`)
    now[`${path}, ${name}`] = { read: r.ok ? sum(0) : `refused, ${r.status}`, wrote: r.ok ? sum(1) : `refused, ${r.status}` }
    return r.ok ? JSON.parse(text).value : null
  })
  if (gone.length) { bad++; console.log(`FAIL not done: ${gone.join(' | ')}`) }
  const none = reads.filter((p) => !seen.has(p) && !Object.values(NOT).some((r) => r.test(p)))
  if (none.length) { bad++; console.log(`FAIL what do these read? They are to stand in scripts/asked.mjs, or in NOT here with why not: ${none.join(', ')}`) }
} finally { await server.end(); if (dir) rmSync(dir, { recursive: true, force: true }) }
if (has('--show')) for (const [k, v] of Object.entries(now).sort((a, b) => top(b[1]) - top(a[1]))) console.log(`${Object.values(v).map((n) => String(n).padStart(8)).join('')}  ${k}`)
if (has('--write')) { writeFileSync(file, `{\n${Object.entries(now).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`); console.log(`${Object.keys(now).length} questions written, ${took()}`); process.exit(bad ? 1 : 0) }
const was = JSON.parse(readFileSync(file, 'utf8')), less = []
for (const [k, v] of Object.entries(now)) for (const [kind, n] of Object.entries(v)) {
  const had = was[k]?.[kind]
  if (had === undefined) { bad++; console.log(`FAIL ${k}: ${n} rows, and no figure for it yet (npm run most -- --write)`) }
  else if (typeof n !== typeof had || (typeof n === 'string' && n !== had)) { bad++; console.log(`FAIL ${k}, for ${kind}: ${n}, where it was ${had}`) }
  else if (n > may(had, kind)) { bad++; console.log(`FAIL ${k}, for ${kind === 'nobody' ? 'nobody signed in' : kind === 'read' || kind === 'wrote' ? `what it ${kind}` : `one who follows ${kind}`}: ${n} rows, where it was ${had}`) }
  else if (n < had * 0.7 - 60) less.push(k)
}
for (const [k, v] of Object.entries(was)) for (const kind in v) if (now[k]?.[kind] === undefined) { bad++; console.log(`FAIL ${k} has a figure for ${kind} and is asked no more`) }
if (less.length) console.log(`     less than it was, so write it down (npm run most -- --write), or it may creep back: ${[...new Set(less)].join('; ')}`)
console.log(`${bad ? 'FAIL' : 'ok  '} ${Object.keys(now).length} questions, each as three readers, and what one does, ${took()}${bad ? `: ${bad} to look at` : ''}`)
process.exit(bad ? 1 : 0)
