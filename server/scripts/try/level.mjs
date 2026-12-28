// Two laps that Compare calls level are said to be so in every answer (SRV-97.1). A made-up pair 0.12 s apart by receivers that wander is put wherever two laps can stand beside each other, and then every
// question there is (src/methods.ts) is asked with whatever it may be about. In what comes back, two laps that are beside each other have to say how they stand: by both their lines, by what the
// one says of the other (`beside`, `lined`), or by `levelS`. Nobody lists the questions here: a new one is asked by itself, and one that forgets it is red.
import { readFileSync } from 'node:fs'
import { BASE, as, done, ok, sampleDrive, unbroken } from '../client.mjs'

const C = 'community/', run = Date.now().toString(36), h = ['a', 'b', 'c'].map((x) => `level_${x}${run}`), [a, b, c] = await Promise.all(h.map((x) => as(x))), nobody = await as(), given = await sampleDrive(), DAY = 864e5
delete given.trace.openMs
delete given.trace.drift
const base = given.lapTimeS, mid = (v) => { const m = (Math.min(...v) + Math.max(...v)) / 2; return v.map((x) => x - m) }, at = (s) => Math.round(s * 1000) / 1000
/** The sample's lap in another time, by a receiver that is `m` off, here to one side and there to the other. */
const drive = (s, m) => { const l = given.trace, k = s / l.t.at(-1), speed = l.speed.map((v) => v / k), n = l.t.length - 1, off = (f) => l.t.map((_, i) => m * Math.sin((2 * Math.PI * f * i) / n + f))
  return { ...l, t: l.t.map((t, i) => (i === n ? s : Math.round(t * k * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed), x: mid(l.x.map((x, i) => x + off(1)[i])), y: mid(l.y.map((y, i) => y + off(2)[i])) } }
const share = (p, s, m, track, caption = '') => p.ask('social/share', { track, lapTimeS: s, trace: drive(s, m), vehicleClass: 'Senior', conditions: 'Dry', caption, visibility: 'public' })
// ---- everywhere two can stand: friends, rivals, a club with a day, a challenge, a duel, a comparison, a poll, a review, a goal, a day
await Promise.all([a.ask('social/follow', h[1]), b.ask('social/follow', h[0]), b.ask('social/rival', h[0], true), a.ask('social/rival', h[1], true)])
await unbroken(864e5, 60)   // a day is made of a lap that was driven on it
const own = await share(a, at(base + 0.12), 0, { name: `Level ${run}` }), track = own.track.id, club = await a.ask('social/makeClub', { name: `Level ${run}`, homeTrackId: track })
await b.ask('social/joinClub', club.id, true)
const cup = await a.ask('social/makeChallenge', { title: `Level ${run}`, trackId: track, vehicleClass: 'Senior', endsAt: Date.now() + 5 * DAY })
const slow = await share(a, at(base + 0.1), 0, { id: track }), quick = await share(b, base, 3, { id: track }), third = await share(c, at(base + 9), 3, { id: track })
const duel = await a.ask(`${C}duels/askDuel`, { handle: h[1], trackId: track, vehicleClass: 'Senior', format: 'best', days: 3 })
await b.ask(`${C}duels/answerDuel`, duel.id, true)
const x = await a.ask(`${C}analyses/postAnalysis`, { a: slow.id, b: quick.id, title: 'Two', text: '', notes: [], visibility: 'public' }), tale = await b.ask(`${C}stories/addStory`, { poll: { ask: 'Who?', a: { kind: 'lap', postId: slow.id }, b: { kind: 'lap', postId: quick.id } } })
await a.ask('social/setGoal', { postId: quick.id })
const again = await share(b, at(base - 0.1), -3, { id: track }, 'later')   // of a driver's own two too: a best, and a record, by less than the lines show
const midnight = new Date(); midnight.setHours(0, 0, 0, 0)
const start = midnight.getTime(), date = `${midnight.getFullYear()}-${String(midnight.getMonth() + 1).padStart(2, '0')}-${String(midnight.getDate()).padStart(2, '0')}`
const day = await a.ask(`${C}days/makeDay`, { trackId: track, date, from: start })
await a.ask(`${C}days/askToDay`, day.id, [h[1]]); await b.ask(`${C}days/joinDay`, day.id, true)
const want = await a.ask(`${C}reviews/askReview`, { postId: slow.id, vs: again.id, ask: 'Where?', to: { anyone: true } })
// ---- every question, by everybody, about each of these
const src = readFileSync(new URL('../../src/methods.ts', import.meta.url), 'utf8').replace(/ as const/g, '').replace(/export const (\w+)/g, 'out.$1'), out = {}
new Function('out', src)(out)
const reads = [...Object.entries(out.SOCIAL).map(([m, k]) => [`social/${m}`, k]), ...[['community', out.COMMUNITY], ['more', out.MORE]].flatMap(([k, g]) => Object.entries(g).flatMap(([t, l]) => Object.entries(l).map(([m, w]) => [`${k}/${t}/${m}`, w])))].filter(([, w]) => w === 'reads').map(([p]) => p)
const ids = [slow.id, quick.id, again.id], from = start, about = [[], [track], [track, { vehicleClass: 'Senior' }], [track, {}, null], [track, {}, { first: 5 }], [track, 'Senior'], ...ids.map((id) => [id]), [ids], [h[0]], [h[1]], [h[0], h[1]], [h[0], h[1], null], [cup.id], [club.id], [duel.id], [x.id], [tale.id], [day.id], [want.id], [[start], { lap: slow.id }], [track, from, from + DAY],
  [{ track }], [{ track, vehicleClass: 'Senior' }], [null, { trackId: track }], [null, { scope: 'following' }], [{ track, best: 20 }], [{ club: club.id }], [{ people: '', own: '', fresh: '', ties: '' }], [[from]], [club.id, { trackId: track, vehicleClass: 'Senior', from, to: from + DAY }]]
/** What only lists facts for the page to look laps up in, and says of no two how they stand: whoever draws two of them asks for their lines (web/src/social/who.ts). Each with its reason. */
const FACTS = { 'more/circle/known': 'whom and what the reader has', 'more/circle/reader': 'the same, before', 'more/circle/lapsAt': 'laps to look up, as they were asked for', 'social/goals': 'a time to reach, which is reached or is not' }
const mine = new Map([own, slow, quick, again, third].map((l) => [l.id, l])), byTimes = (p, q) => Math.abs(mine.get(p.id).lapTimeS - mine.get(q.id).lapTimeS)
const lapOf = (v) => { for (const l of [v, v?.post, v?.lap]) if (l && mine.has(l.id) && typeof l.lapTimeS === 'number') return l; return null }, drawn = (l) => !!l.trace?.x?.length
/** How two that are beside each other in `box` stand; null: they do not say. */
const says = (box, p, q, k) => box.levelS ?? p.beside?.[q.id] ?? q.beside?.[p.id] ?? box.beside ?? (drawn(p) && drawn(q) ? 'by their lines' : k ?? null)
const silent = new Map(), told = new Map()
function walk(path, v) {
  if (!v || typeof v !== 'object') return
  const kids = Object.values(v), found = kids.map(lapOf)
  // What a lap is told to have beaten, though the other is not named.
  if (v.honour?.byS && mine.has(v.id)) note(path, v.honour.byS > 1 || (v.honour.levelS ?? 0.07) > v.honour.byS, `${v.id === quick.id ? 'the quick one' : 'one'} has ${v.honour.kind} by ${v.honour.byS}, level under ${v.honour.levelS}`)
  if (Array.isArray(v)) { for (let i = 1; i < v.length; i++) for (const j of new Set([0, i - 1])) { const [p, q] = [found[j], found[i]]; if (p && q && p.id !== q.id && v[i] !== q && 'rank' in v[i]) judge(path, v[i], p, q, v[i].lined?.[j ? 1 : 0]) } }
  else {
    for (let i = 0; i < kids.length; i++) for (let j = 0; j < i; j++) if (found[i] && found[j] && found[i].id !== found[j].id) judge(path, v, found[j], found[i])
    if (Array.isArray(v.laps) && found.some(Boolean)) for (const l of v.laps) { const p = found.find(Boolean), q = lapOf(l); if (q && q.id !== p.id && 'byS' in l) judge(path, l, p, q) }
    // Two a level below: the sides of a duel, a record and the one before it.
    const deep = kids.map((k) => (k && !Array.isArray(k) ? lapOf(k.lap ?? k.post) : null))
    if (v.from && v.to && lapOf(v.from) && lapOf(v.to)) judge(path, v, lapOf(v.from), lapOf(v.to))
    if (v.byS && deep && lapOf(v.lap) && 'until' in v) note(path, v.byS > 1 || (v.levelS ?? 0.07) > v.byS, `a record by ${v.byS}, level under ${v.levelS}`)
    if (v.leader && v.drivers > 1 && mine.has(v.leader.id)) note(path, v.level >= 1, `${v.leader.lapTimeS} leads alone`)
  }
  for (const k of kids) walk(path, k)
}
const note = (path, is, what) => { if (FACTS[path]) return; told.set(path, (told.get(path) ?? 0) + 1); if (!is) silent.set(path, what) }
const judge = (path, box, p, q, k) => { if (!mine.has(p.id) || !mine.has(q.id) || byTimes(p, q) > 1) return; const s = says(box, p, q, k); note(path, s === 'by their lines' || s > byTimes(p, q), `${p.lapTimeS} and ${q.lapTimeS}: ${s}`) }
// Readers of no lap ask everything about everything, a part each, for so many a minute are one's share (src/index.ts). Where an answer has one of the laps in it, and is not the same as without a word, the two themselves ask it too.
const answered = new Set(), worth = [], has = (r) => { const t = JSON.stringify(r); return [...mine.keys()].some((id) => t.includes(id)) }, few = async (all, f) => { for (let n = 0; n < all.length; n += 12) await Promise.all(all.slice(n, n + 12).map(f)) }
const late = new Map(), heard = (p, r) => { if (r.error?.message.startsWith("That was a lot")) late.set(p, (late.get(p) ?? 0) + 1); if (r.error) return false; answered.add(p); walk(p, r.value); return true }
await Promise.all(Array.from({ length: 4 }, async (_, k) => {
  const who = await as(`level_r${k}${run}`), bare = new Map()
  await few(reads, async (p) => { const r = await who.once(p); bare.set(p, JSON.stringify(r)); heard(p, r) })
  for (const args of about.filter((x, i) => x.length && i % 4 === k)) await few(reads, async (p) => { const r = await who.once(p, ...args); if (JSON.stringify(r) !== bare.get(p) && heard(p, r) && has(r)) worth.push([p, args]) })
  await who.ask('more/account/close', `level_r${k}${run}`, true)
}))
await Promise.all([a, b].map((who) => few([...reads.map((p) => [p, []]), ...reads.filter((p) => !answered.has(p)).flatMap((p) => about.slice(1).map((args) => [p, args])), ...worth], async ([p, args]) => heard(p, await who.once(p, ...args)))))
const unasked = reads.filter((p) => !answered.has(p))
ok(`${answered.size} of ${reads.length} questions that are read answer${unasked.length ? `; not with any of these: ${unasked.join(' ')}` : ''}`, answered.size > reads.length * 0.8)
ok(`${told.size} of them have the two beside each other, and all say how they stand${[...silent].map(([p, w]) => `\n       ${p}: ${w}`).join('')}`, told.size > 20 && !silent.size)
if (process.env.SAY) console.log('too often:', late)
if (process.env.SAY) console.log([...told].map(([p, n]) => `${silent.has(p) ? 'quicker' : 'level  '}  ${p}  (${n})`).sort().join('\n'), BASE)
// The list says of a challenge what its own page does: both share the first place there, and the third does not (SRV-97).
const listed = await Promise.all([a, b, c].map(async (p) => (await p.ask('social/challenges')).find((x) => x.id === cup.id)?.me)), paged = await Promise.all([a, b, c].map(async (p) => (await p.ask('social/challenge', cup.id)).me))
ok('a challenge, listed and by itself: who shares the first place', [listed, paged].every((l) => JSON.stringify(l.map((m) => [m?.rank, !!m?.level])) === '[[2,true],[1,true],[3,false]]'))
await Promise.all([a, b, c].map((p, i) => p.ask('more/account/close', h[i], true)))
done()
