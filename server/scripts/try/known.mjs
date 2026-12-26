// Who the reader is, in parts (SRV-85): together what `reader` says in one; a part whose mark is still good is not sent again; and whoever may not see somebody or a lap finds
// neither in any part. Their other pages hear when it is another.
import { as, BASE, done, ok, sampleLap } from '../client.mjs'
const run = Date.now().toString(36).slice(-6), name = (x) => `known_${x}${run}`, nobody = await as(), given = await sampleLap(1), K = 'more/circle/known'
const [a, b, d] = await Promise.all(['a', 'b', 'd'].map(async (x) => { const p = await as(name(x)); return Object.assign(p, { id: (await p.ask('social/me')).id }) }))
const share = (p, key, more) => p.ask('social/share', { key: `known-${key}-${run}`, track: { id: given.track.id }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
const ALL = { ties: '', people: '', own: '', fresh: '' }, by = (l) => [...l].sort((x, y) => (x.id < y.id ? -1 : 1)), flat = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1))) : x))
/** The parts put together as the page does (web/online/reader.ts), without what is not sent. */
const whole = ({ ties, people, own, fresh, me, ...k }) => ({ ...k, me, ...ties.is, people: by(new Map([me, ...people.is, ...own.is.people, ...fresh.is.people].filter(Boolean).map((u) => [u.id, u])).values()), tracks: by(new Map([...own.is.tracks, ...fresh.is.tracks].map((t) => [t.id, t])).values()), posts: by([...own.is.posts.map((p) => (p.author ? p : { ...p, author: me.id, mine: true })), ...fresh.is.posts]) })
const same = async (who, p) => {
  let x, y
  // Others write meanwhile.
  for (let n = 0; n < 8; n++) { const [k, r] = await Promise.all([p.ask(K, ALL), p.ask('more/circle/reader')]); x = flat(whole(k)); y = flat({ ...r, people: by(r.people), tracks: by(r.tracks), posts: by(r.posts.map(({ likeCount: _, commentCount: _c, ...q }) => q)) }); if (x === y) break; await new Promise((f) => setTimeout(f, 200 * n)) }
  ok(`${who}: the parts are the whole`, x === y)
  if (x !== y) { let i = 0; while (x[i] === y[i]) i++; console.log('     is ', x.slice(i - 80, i + 160), '\n     not', y.slice(i - 80, i + 160)) }
}
const L = await share(a, 'a'), H = await share(b, 'b'), F = await share(b, 'f', { visibility: 'followers' }), P = await share(b, 'p', { visibility: 'private' })
await a.ask('social/follow', name('b'), true)
await b.ask('social/follow', name('a'), true)
await d.ask('social/follow', name('a'), true)
await a.ask('social/mute', name('d'), true)
await same('signed out', nobody)
await same('signed in', a)
await same('another', b)

// ---- the small part alone, and marks
const small = await a.ask(K)
ok('the small part alone: who, their rules, whom they shut out', flat(Object.keys(small).sort()) === flat(['blocked', 'me', 'muted', 'privacy']) && small.me.id === a.id && small.muted.includes(d.id) && JSON.stringify(small).length < 2000)
const first = await a.ask(K, { ties: '', own: '' }), again = await a.ask(K, { ties: first.ties.v, own: first.own.v })
ok('what is still the same is not sent again', !('is' in again.ties) && !('is' in again.own) && again.own.v === first.own.v && !('people' in again))
await b.ask('social/like', L.id, true)
ok('nor after a like, which is not in it', !('is' in (await a.ask(K, { own: first.own.v })).own))
ok('one that is another comes whole', (await share(a, 'a2')) && (await a.ask(K, { ties: first.ties.v, own: first.own.v })).own.is.posts.length === first.own.is.posts.length + 1)
const own = (await a.ask(K, { own: '' })).own.is
ok('of one\'s own laps nobody says whose they are', own.posts.length === 2 && own.posts.every((p) => !p.author && !p.mine))

// ---- who may not see
const has = async (p, id) => JSON.stringify(await p.ask(K, ALL)).includes(id)
ok('for followers: to a follower, and to nobody else', await has(a, F.id) && !(await has(d, F.id)) && !(await has(nobody, F.id)))
ok('private: to its driver alone', await has(b, P.id) && !(await has(a, P.id)) && !(await has(d, P.id)) && !(await has(nobody, P.id)))
const mark = (await a.ask(K, { ties: '' })).ties.v
await b.ask('social/block', name('a'), true)
const after = await a.ask(K, { ...ALL, ties: mark })
ok('whoever blocked them is in no part, and the old mark is no good', 'is' in after.ties && ![b.id, H.id, F.id].some((id) => JSON.stringify(after).includes(id)))
ok('the one who blocked is told whom, the other nothing', (await b.ask(K)).blocked.includes(a.id) && !(await a.ask(K)).blocked.length)
await same('blocked', a)
await same('who blocked', b)
await b.ask('social/block', name('a'), false)

// ---- hostile
for (const x of [[], 'own', { all: '' }, { own: 1 }, { own: 'x'.repeat(41) }]) ok(`refused: ${JSON.stringify(x)?.slice(0, 30)}`, await a.fails('invalid', K, x))

// ---- their other pages hear of it
const ws = new WebSocket(`${BASE.replace('http', 'ws')}/api/live`, { headers: { Cookie: a.cookie(), Origin: BASE } }), told = []
ws.onmessage = (e) => told.push(...(JSON.parse(e.data).names ?? []))
await new Promise((f) => { ws.onopen = f; ws.onerror = f })
const hears = async (what, f) => { told.length = 0; await f(); for (let i = 0; i < 40 && !told.includes('reader'); i++) await new Promise((r) => setTimeout(r, 50)); ok(`their other pages hear: ${what}`, told.includes('reader')) }
await hears('a follow', () => a.ask('social/follow', name('b'), true))
await hears('no mute any more', () => a.ask('social/mute', name('d'), false))
await hears('a block', () => a.ask('social/block', name('d'), true))
await hears('no block any more', () => a.ask('social/block', name('d'), false))
await hears('another name', () => a.ask('social/updateMe', { handle: name('a'), name: 'Known A' }))
await hears('another rule', async () => a.ask('social/setPrivacy', { ...(await a.ask('social/privacy')), comments: 'followers' }))
await hears('a lap', () => share(a, 'a3'))
ws.close()
done()
