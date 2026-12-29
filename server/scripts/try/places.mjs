// A long leaderboard a page at a time, and the places around a lap (SRV-75, `more/boards/{board,near}`) against `social/leaderboard`: 104 drivers on a track of their own.
import { as, done, ok, sampleLap } from '../client.mjs'
const run = Date.now().toString(36).slice(-6), N = 104, nobody = await as(), all = []
for (let i = 0; i < N; i += 8) all.push(...await Promise.all(Array.from({ length: Math.min(8, N - i) }, (_, k) => as(`places_${i + k}x${run}`))))
const given = await sampleLap(1), laps = [], { trace } = given
const share = (p, n, i, track, more) => p.ask('social/share', { key: `places-${n}-${run}`, track, lapTimeS: Math.round((trace.t.at(-1) + i * 0.01) * 1000) / 1000, trace: { ...trace, t: trace.t.map((t, k, l) => (k === l.length - 1 ? Math.round((t + i * 0.01) * 1000) / 1000 : t)) }, vehicleClass: i % 2 ? 'Rental' : 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
laps.push(await share(all[0], 0, 0, { name: `Places ${run}` }))
const track = laps[0].track.id
for (let i = 1; i < N; i += 8) laps.push(...await Promise.all(Array.from({ length: Math.min(8, N - i) }, (_, k) => share(all[i + k], i + k, i + k, { id: track }))))
const bare = (e) => ({ ...e, post: { ...e.post, trace: undefined, levelS: undefined, openMs: undefined } }), str = (l) => JSON.stringify(l.map(bare)), whole = (p, f = {}) => p.ask('social/leaderboard', track, f)
const walk = async (p, f = {}) => { const out = []; let next = null, one, first, n = 0; do { one = await p.ask('more/boards/board', track, f, next); first ??= one; out.push(...one.items); next = one.next } while (next && ++n < 20); return { ...first, items: out, pages: n + 1 } }
const refused = async (f) => { try { await f(); return null } catch (e) { return e.code ?? String(e) } }

for (const [who, p] of [['signed out', nobody], ['the last of them', all[N - 1]], ['the first', all[0]]]) {
  const [is, want] = await Promise.all([walk(p), whole(p)]), at = want.findIndex((e) => p !== nobody && e.post.mine)
  ok(`${who}: page by page the same places, without their lines`, is.pages === 2 && str(is.items) === str(want) && is.items.every((e) => !e.post.trace) && is.total === N && Math.abs(is.slowestS - want.at(-1).gapS) < 1e-9)
  ok(`${who}: one's own place at once, and whoever is just ahead`, str(is.own) === str(at >= 60 ? want.slice(at - 1, at + 1) : []))
}
const senior = await walk(nobody, { vehicleClass: 'Senior' })
ok('a short one is whole', senior.pages === 1 && senior.next === null && str(senior.items) === str(await whole(nobody, { vehicleClass: 'Senior' })))
const mid = laps[70], want = await whole(nobody), near = await nobody.ask('more/boards/near', track, {}, { first: 1, timeS: mid.lapTimeS, userId: all.length && laps[20].author.id })
const same = (l) => JSON.stringify(l) === JSON.stringify(want.filter((e) => l.some((x) => x.post.id === e.post.id)))
ok('around a lap: the first, twenty ahead, ten behind, and around a driver, with their lines and in order', near.total === N && same(near.rows) && [0, 16, 24, 50, 70, 80].every((i) => near.rows.some((e) => e.post.id === want[i].post.id)) && !near.rows.some((e) => [1, 15, 25, 49, 81].some((i) => e.post.id === want[i].post.id)))
{ // SRV-103: of a leaderboard longer than a page, where the middle of it is; it goes with the first page alone.
  const b = await nobody.ask('more/boards/board', track, {}, null), t = want.map((e) => e.post.lapTimeS), off = Math.floor(t.length / 4)
  ok('between which times the middle half of all drivers are', JSON.stringify(b.middle) === JSON.stringify({ from: t[off], to: t[t.length - 1 - off], n: t.length - 2 * off, of: t.length }) && !('middle' in await nobody.ask('more/boards/board', track, {}, b.next)))
}
const at_ = { first: 1, timeS: mid.lapTimeS, userId: laps[20].author.id }, plain_ = await nobody.ask('more/boards/near', track, {}, { ...at_, bare: true }), full = await nobody.ask('more/boards/near', track, {}, at_), less = ({ post: { trace: _, levelS: _a, openMs: _b, ...post }, ...e }) => JSON.stringify({ ...e, post })
ok('without their lines the same places are said, and no line is sent', plain_.rows.length > 5 && plain_.rows.every((e) => !e.post.trace) && full.rows.every((e) => e.post.trace.t.length) && plain_.rows.map(less).join() === full.rows.map(less).join() && plain_.total === full.total && await nobody.fails('invalid', 'more/boards/near', track, {}, { ...at_, lines: 1 }))
const own = await all[40].ask('more/boards/near', track, {}, { first: 2 })
ok('the first two and one\'s own', own.rows.length === 3 && own.rows[2].post.mine && own.rows[2].rank === 41)
const named = await nobody.ask('more/boards/near', track, {}, { first: 0, q: `places_90x${run}` })
ok('by a name', named.rows.length === 1 && named.rows[0].post.id === laps[90].id && named.rows[0].rank === 91)
await all[1].ask('social/block', `places_0x${run}`, true)
ok('nothing of whom one blocked', !JSON.stringify([await walk(all[1]), await all[1].ask('more/boards/near', track, {}, { first: 5, timeS: 0 })]).includes(`"places_0x${run}"`))
const bad = [['near', track, {}, null], ['near', track, {}, { first: 41 }], ['near', track, {}, { first: 1, timeS: 'x' }], ['near', track, {}, { first: 1, q: {} }], ['near', track, {}, { first: 1, x: 1 }], ['board', track, {}, 'x'], ['board', track, {}, 7], ['board', track, { x: 1 }, null]]
const said = await Promise.all(bad.map(([m, ...a]) => refused(() => nobody.ask(`more/boards/${m}`, ...a))))
ok('a hostile argument is refused in words', said.every((c) => c === 'invalid' || c === 'not-found'))
for (let i = 0; i < N; i += 8) await Promise.all(laps.slice(i, i + 8).map((l, k) => all[i + k].ask('social/remove', l.id)))
done()
