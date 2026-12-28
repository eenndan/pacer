// The social app's calculations without a browser (WEB-227: out of analysis/check.mjs, to run beside it): npm run check -- social
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

process.env.TZ = 'UTC'
process.removeAllListeners('warning') // the type-stripping notice
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.endsWith('.css')) return { url: 'data:text/javascript,', shortCircuit: true }
    if ((spec.startsWith('./') || spec.startsWith('../')) && !/\.[cm]?[jt]s$/.test(spec) && ctx.parentURL) {
      const u = new URL(spec + '.ts', ctx.parentURL)
      if (existsSync(fileURLToPath(u))) return next(u.href, ctx)
    }
    return next(spec, ctx)
  },
})
const here = dirname(fileURLToPath(import.meta.url)), web = join(here, '..', '..')
let failures = 0
const fail = (m) => { failures++; console.log(`FAIL ${m}`) }

// ---- WEB-331: the sample's held laps and their clock ----------------------------------------------
{
  const W = await import('../social/synthetic.ts'), L = await import('../social/later.ts'), Q = await import('../social/maths.ts'), HOUR = 36e5, DAY = 24 * HOUR
  const eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`social later: ${what}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`) }
  const kept = new Map(), had = globalThis.localStorage
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) } })
  const E = await import('../social/sampleEpoch.ts?with-a-store'), KEY = 'pacer.sampleWorld', now = Date.now(), at = (days, f) => { const D = Date.now; Date.now = () => now + days * DAY; try { return f() } finally { Date.now = D } }
  const perDay = Array.from({ length: 28 }, (_, d) => L.PLAN.filter((t) => t >= d * DAY && t < (d + 1) * DAY).length)
  eq('two or three a day for four weeks, then none', [perDay.every((n) => n === 2 || n === 3), L.PLAN.length, L.PLAN.every((t, i) => !i || t > L.PLAN[i - 1]), L.PLAN[0] >= E.FIRST], [true, perDay.reduce((a, b) => a + b), true, true])
  const w = W.makeWorld(), clock = { at: W.NEWEST, from: W.NEWEST + 50 * 6e4, high: 0 }, once = new L.Later(w, clock), bit = new L.Later(w, clock)
  once.upTo(Infinity)
  for (let d = 0; d < 40; d++) { bit.upTo(clock.from + d * DAY); eq(`no lap before its time on day ${d}`, bit.laps.every((p) => p.createdAt <= clock.from + d * DAY) && bit.next > clock.from + d * DAY, true) }
  eq('day by day or all at once, the same laps and words', JSON.stringify([bit.laps, bit.said]), JSON.stringify([once.laps, once.said]))
  eq('and then nothing more', [once.next, once.laps.length], [null, L.PLAN.length])   // Infinity as JSON
  eq('nobody twice in a row, no words twice', [once.laps.some((p, i) => i && p.author.id === once.laps[i - 1].author.id), once.laps.filter((p, i, all) => p.caption && all.findIndex((q) => q.caption === p.caption) !== i).length], [false, 0])
  eq('none has the words of a first one', once.laps.filter((p) => p.caption && w.posts.some((q) => q.caption === p.caption)).length, 0)
  eq('all told apart by their id', [once.laps.every((p) => E.isLater(p.id) && !E.fromStart(p)), w.posts.every((p) => E.fromStart(p) && !E.isLater(p.id))], [true, true])
  const { honours } = Q.honoursOf([...once.laps, ...w.posts]), fell = once.laps.filter((p) => honours.get(p.id)?.kind === 'record').length
  eq('now and then a record falls', fell >= 6 && fell <= 20, true)
  eq('nothing is said of a lap before it is there', once.said.every((c) => c.createdAt > once.laps.find((p) => p.id === c.postId).createdAt), true)
  // The clock: never dated anew.
  const first = at(0, () => E.sampleClock(0)), names = ['at', 'from']
  for (const d of [1, 2, 7, 40, -0.5]) eq(`the days begin where they began, ${d} days on`, names.map((k) => at(d, () => E.sampleClock(0))[k]), names.map((k) => first[k]))
  const of = () => JSON.parse(kept.get(KEY)), put = (k) => kept.set(KEY, JSON.stringify(k))
  put(first); at(3, () => E.sampleNow()); eq('put back an hour, what was seen is still there', at(3 - 1 / 24, () => E.sampleNow()), now + 3 * DAY)
  put({ at: now - 9 * DAY, held: true }); let k = E.sampleClock(0)
  eq('an epoch of before stays, and the held ones begin now', [k.at, k.from <= Date.now() && Math.abs(now - k.from) < 6e5, k.held], [now - 9 * DAY, true, true])
  put({ at: now - 9 * DAY }); eq('also one that nobody had shared a lap over', E.sampleClock(0).at, now - 9 * DAY)
  put({ ...first, high: now + 40 * DAY }); k = at(0, () => E.sampleClock(0)); eq('a clock 40 days ahead was wrong: all of it is as old as it was', [k.at, k.from, k.high], [first.at - 40 * DAY, first.from - 40 * DAY, now])
  put({ ...first, high: now + 40 * DAY, held: true }); eq('not where a lap of one\'s own stands among them', at(0, () => E.sampleClock(0)).at, first.at)
  // A backup.
  const ago = (d) => ({ at: now - d * DAY - 50 * 6e4, from: now - d * DAY, high: now }), out = (c) => L.PLAN.filter((_, i) => L.outAt(c, i) <= Math.max(now, c.high)).length, join = (a, b) => { L.joinClock(a, b, now); return of() }
  eq('a new browser takes the days of the file', join(ago(7), ago(0)).from, now - 7 * DAY)
  k = join(ago(7), { ...ago(3), held: true })
  eq('one in use keeps its own, and has what the file had seen', [k.from, out(k) >= out(ago(7)), L.PLAN.every((_, i) => !i || L.outAt(k, i) > L.outAt(k, i - 1))], [now - 3 * DAY, true, true])
  eq('and goes on from there', L.PLAN.slice(out(k)).every((t, i) => L.outAt(k, i + out(k)) === k.from + t), true)
  k = join(ago(3), { ...ago(7), held: true }); eq('a file that had seen less changes nothing', [k.from, k.early], [now - 7 * DAY, null].map((v) => v ?? undefined))
  eq('a clock that does not hold is none', [L.readClock(null), L.readClock({ at: 1 }), L.readClock({ at: 5, from: 2, high: 3 }), L.readClock({ at: 'x', from: 2, high: 3 })], [null, null, null, null])
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: had })
}

// ---- WEB-98: the social app's sample world and its arithmetic ------------------------------------
// The generator is a pure function of its seed (the digest is the content's: a change to it is a
// decision, re-typed here), its laps are lap-like, nothing in it says where or by whom; the thirds,
// the Δ and the leaderboard are held on hand-made cases and on every sample track.
{
  const W = await import('../social/synthetic.ts'), Q = await import('../social/maths.ts'), RT = await import('../social/routes.ts')
  const C = await import('../social/contracts.ts')
  const eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`social ${what}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`) }
  const plain = (w) => JSON.stringify({ ...w, followers: [...w.followers], saves: [...w.saves] })
  const w = W.makeWorld()
  eq('same seed, same world', plain(W.makeWorld()) === plain(w), true)
  eq('another seed, another world', plain(W.makeWorld(7)) === plain(w), false)
  // WEB-114: `?social-scale=`: a longer world is the same one going on into the past; an empty one has its tracks and drivers
  const said = (p) => [p.id, p.author.id, p.track.id, p.lapTimeS, p.createdAt, p.caption].join()
  const big = W.makeWorld(W.SEED, 500), none = W.makeWorld(W.SEED, 0)
  eq('500 laps, twice the same', big.posts.length === 500 && plain(W.makeWorld(W.SEED, 500)) === plain(big), true)
  eq('its first 60 are the sample world\'s', big.posts.slice(0, 60).map(said).join('|'), w.posts.slice(0, 60).map(said).join('|'))
  eq('newest first to the last of them', big.posts.every((p, i) => !i || p.createdAt < big.posts[i - 1].createdAt), true)
  eq('nobody has shared', [none.posts.length, none.comments.length, none.tracks.length, none.users.length].join(), [0, 0, w.tracks.length, w.users.length].join())
  eq('sizes', [w.users.length, w.tracks.length, w.posts.length], [24, 10, 210])
  eq('ids and handles unique', [new Set(w.posts.map((p) => p.id)).size, new Set(w.users.map((u) => u.handle)).size, w.users.every((u) => C.HANDLE_RE.test(u.handle))], [210, 24, true])
  for (const t of w.tracks) {
    const o = t.outline, side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
    let cross = 0
    for (let i = 0; i < o.length; i++) for (let j = i + 2; j < o.length; j++) {
      if (i === 0 && j === o.length - 1) continue
      const [a, b, c, d] = [o[i], o[i + 1], o[j], o[(j + 1) % o.length]]
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) cross++
    }
    eq(`${t.name}'s outline crosses itself`, cross, 0)
  }
  for (const p of w.posts) {
    const { t, speed, x, y } = p.trace, n = t.length
    if (n !== Q.TRACE_N || [speed, x, y].some((a) => a.length !== n)) fail(`social ${p.id}: columns differ in length`)
    if (t[0] !== 0 || Math.abs(t[n - 1] - p.lapTimeS) > 1e-9 || t.some((v, i) => i && v <= t[i - 1])) fail(`social ${p.id}: elapsed time is not the lap's`)
    if (Math.round(1000 * p.sectorsS.reduce((a, b) => a + b, 0)) !== Math.round(1000 * p.lapTimeS)) fail(`social ${p.id}: the thirds do not sum to the lap`)
    if (p.lapTimeS < 20 || p.lapTimeS > 90 || p.trace.minSpeed < 5 || p.trace.maxSpeed > 45) fail(`social ${p.id}: not lap-like (${p.lapTimeS} s, ${p.trace.minSpeed}-${p.trace.maxSpeed} m/s)`)
    const v = p.trace.lengthM / p.lapTimeS
    if (v < p.trace.minSpeed || v > p.trace.maxSpeed) fail(`social ${p.id}: its length and time disagree with its speeds`)
  }
  eq('comment counts', w.posts.map((p) => p.commentCount), w.posts.map((p) => w.comments.filter((c) => c.postId === p.id).length))
  eq('newest first', w.posts.every((p, i) => !i || p.createdAt < w.posts[i - 1].createdAt), true)
  // a leaderboard by hand: best per driver, equal times share a rank, the class filter re-bases the gaps
  const lap = (who, s, cls, at) => ({ id: `${who}${at}`, author: { id: who }, lapTimeS: s, vehicleClass: cls, createdAt: at, visibility: 'public' })
  const made = [lap('a', 41.5, 'Junior', 1), lap('b', 40.25, 'Senior', 2), lap('a', 40.75, 'Junior', 3), lap('c', 40.75, 'Junior', 4), lap('d', 42.001, 'Junior', 5)]
  const show = (r) => r.map((e) => [e.rank, e.post.author.id, e.gapS])
  eq('leaderboard', show(Q.rankLaps(made)), [[1, 'b', 0], [2, 'a', 0.5], [2, 'c', 0.5], [4, 'd', 1.751]])
  eq('leaderboard by class', show(Q.rankLaps(made, 'Junior')), [[1, 'a', 0], [1, 'c', 0], [3, 'd', 1.251]])
  eq('leaderboard of nothing', Q.rankLaps([]), [])
  // Δ and thirds on a lap at 10 m/s against one at 8 m/s
  const flat = (v) => Q.makeTrace({ dist: [0, 50, 400], t: [0, 50 / v, 400 / v], speed: [v, v, v], x: [0, 50, 400], y: [0, 0, 0] }, 400 / v)
  const d = Q.deltaTo(flat(10), flat(8))
  eq('Δ', [d[0], d[100], d[200]].map((q) => +q.toFixed(6)), [0, -5, -10])
  eq('thirds', Q.sectorsOf(flat(10)), [13.333, 13.334, 13.333])
  // WEB-100: a clip's clock along the lap and back again, on a lap that slows; both ends clamped
  const clock = Array.from(Q.alongLap([10, 20, 30, 50], [2, 3, 5, 8], 5))
  eq('the clip\'s clock', clock, [2, 3, 5, 6.5, 8])
  eq('time to place and back', [0, 0.1, 0.25, 0.6, 1].map((f) => +Q.fractionAt(clock, Q.atFraction(clock, f)).toFixed(9)), [0, 0.1, 0.25, 0.6, 1])
  eq('places off the clip', [Q.fractionAt(clock, -1), Q.fractionAt(clock, 99), Q.fractionAt([0, 0, 1], 0)], [0, 1, 0])
  eq('no trace from a parked lap', Q.makeTrace({ dist: [0, 0], t: [0, 9], speed: [0, 0], x: [0, 0], y: [0, 0] }, 9), null)
  eq('routes', ['', '#/', '#/analyse', '#/lap/a%2Fb', '#/lap/a/vs/b', '#/track/q', '#/u/x', '#/me', '#/lap', '#/%', '#/following', '#/tracks', '#/tracks/x', '#/records', '#/lap/a/analysis', '#/lap/a/analysis/vs/b', '#/lap/a/analysis/b'].map((h) => RT.parseRoute(h)),
    [{ page: 'home', scope: 'everyone' }, { page: 'home', scope: 'everyone' }, { page: 'analyse' }, { page: 'lap', id: 'a/b', vs: null }, { page: 'more', path: 'compare', args: ['b', 'a'], q: '' },
      { page: 'track', id: 'q' }, { page: 'user', handle: 'x' }, { page: 'me' }, { page: 'lost' }, { page: 'lost' },
      { page: 'home', scope: 'following' }, { page: 'tracks' }, { page: 'lost' },
      { page: 'records' }, { page: 'study', id: 'a', vs: null }, { page: 'study', id: 'a', vs: 'b' }, { page: 'lost' }])
  // WEB-102: the records by hand, given out of order. a sets it, b ties (nothing), a betters its own (a record), c
  // starts behind (nothing), c betters itself (a best), b takes it; another class and another track are their own.
  const at = (id, who, s, when, cls = 'Junior', track = 'T') => ({ id, author: { id: who }, lapTimeS: s, vehicleClass: cls, createdAt: when, track: { id: track, name: track }, visibility: 'public' })
  const laps = [at('6', 'b', 39.9, 6), at('1', 'a', 41, 1), at('2', 'b', 41, 2), at('3', 'a', 40.5, 3), at('4', 'c', 42, 4), at('5', 'c', 41.75, 5), at('7', 'a', 45, 7, 'Senior'), at('8', 'a', 50, 8, 'Junior', 'S')]
  const told = (l) => [...Q.honoursOf(l).honours].map(([id, h]) => `${id} ${h.kind} ${h.byS} ${h.stands}`).sort()
  eq('honours', told(laps), ['1 record null false', '3 record 0.5 false', '5 best 0.25 true', '6 record 0.6 true', '7 record null true', '8 record null true'])
  eq('honours, the holder deleted', told(laps.filter((p) => p.id !== '6')), ['1 record null false', '3 record 0.5 true', '5 best 0.25 true', '7 record null true', '8 record null true'])
  const steps = (h) => h.map((s) => [s.lap.id, s.byS, s.until])
  const bk = Q.recordBook(laps)
  eq('record book', bk.map((t) => [t.track.id, t.classes.map((c) => [c.vehicleClass, c.lap.id, c.marginS, c.second?.id ?? null, steps(c.history)])]),
    [['S', [['Junior', '8', null, null, [['8', null, null]]]]],
      ['T', [['Junior', '6', 0.6, 'a', [['6', 0.6, null], ['3', 0.5, 6], ['1', null, 3]]], ['Senior', '7', null, null, [['7', null, null]]]]]])
  eq('a tie is no margin', Q.recordBook(laps.slice(1, 3))[0].classes.map((c) => [c.lap.id, c.marginS, c.second.id]), [['1', 0, 'b']])
  // WEB-111: a lap that not everyone sees ranks nowhere, though it is the quickest; by pace it has its place, or the last where nothing is ranked
  const shut = [{ ...at('9', 'd', 30, 9), visibility: 'private' }, { ...at('10', 'd', 31, 10), visibility: 'followers' }, { ...at('11', 'd', 30, 11, 'KZ', 'S'), visibility: 'private' }]
  eq('private laps in the honours, the book and a leaderboard', [told([...shut, ...laps]), JSON.stringify(Q.recordBook([...shut, ...laps])), Q.rankLaps(shut)], [told(laps), JSON.stringify(bk), []])
  const paced = Q.feedOf([...shut, ...laps], { sort: 'pace' }), inFours = []
  let next = null
  do { const p = Q.pageOf(paced, next, 4); inFours.push(...p.items); next = p.next } while (next)
  eq('private laps by pace', [paced.map((p) => p.id).filter((i) => +i > 8), paced[0].offRecord < 0, paced.at(-1).id, 'offRecord' in paced.at(-1), inFours.map((p) => p.id)], [['9', '10', '11'], true, '11', false, paced.map((p) => p.id)])
  for (const t of Q.recordBook(w.posts)) for (const c of t.classes) {
    eq(`${t.track.name} ${c.vehicleClass}: the holder leads the leaderboard`, Q.rankLaps(w.posts.filter((p) => p.track.id === t.track.id), c.vehicleClass)[0].post.id, c.lap.id)
  }
  // ...a sample lap in full: the trace's own samples are among it, and the analysis app's Δ on the Session made
  // of two of them is the lap page's, to the millisecond, at every sample; as is the last to the lap table's.
  const full = new Map(), it = W.worldInSteps(W.SEED, full)
  while (!it.next().done);
  const TS = await import('../social/toSession.ts'), CMP = await import('../analysis/compare.ts')
  let gs = 0
  for (const [id, f] of full) {
    const p = w.posts.find((q) => q.id === id), tele = f(), rec = Q.rankLaps(w.posts.filter((q) => q.track.id === p.track.id))[0].post
    if (tele.t.length !== Q.TELEMETRY_N || p.trace.t.some((v, i) => tele.t[4 * i] !== v || tele.speed[4 * i] !== p.trace.speed[i])) fail(`social ${id}: its telemetry is not its trace`)
    if (tele.g.across.length !== Q.TELEMETRY_N || !tele.g.across.every((v) => Math.abs(v) < 4) || !tele.g.along.every((v) => Math.abs(v) < 3)) fail(`social ${id}: g out of a kart's reach`)
    gs = Math.max(gs, ...tele.g.across.map(Math.abs))
    const s = TS.toSession(id, 'x', 'y', [{ tele, label: 'a' }, { tele: full.get(rec.id)(), label: 'b' }])
    const want = Q.deltaTo(p.trace, rec.trace)
    want.forEach((d, i) => { if (Math.abs(CMP.deltaBetween(s, 1, 2, s.t[4 * i]) - d) > 1e-6) fail(`social ${id}: Δ at sample ${i}: ${CMP.deltaBetween(s, 1, 2, s.t[4 * i])} ≠ ${d}`) })
  }
  // WEB-105: the feed's filters, its order and its pages, over the sample laps against a plain count of them
  const ids = (l) => l.map((p) => p.id).join()
  for (const q of [{}, { trackId: 'marrow-bay' }, { vehicleClass: 'Junior', conditions: 'Dry' }, { since: w.posts[20].createdAt }, { video: true }]) {
    const want = w.posts.filter((p) => (!q.trackId || p.track.id === q.trackId) && (!q.vehicleClass || p.vehicleClass === q.vehicleClass) && (!q.conditions || p.conditions === q.conditions) && !(p.createdAt < q.since) && !q.video)
    eq(`feed ${JSON.stringify(q)}`, ids(Q.feedOf(w.posts, q)), ids(want))
    for (const sort of ['newest', 'pace']) {
      const all = Q.feedOf(w.posts, { ...q, sort }), got = []
      let c = null, pages = 0
      do { const p = Q.pageOf(all, c, 7); got.push(...p.items); c = p.next; pages++ } while (c && pages < 99)
      eq(`feed ${JSON.stringify(q)} by ${sort}, in pages of 7`, ids(got), ids(all))
    }
  }
  const pace = Q.feedOf(w.posts, { sort: 'pace' }), stand = Q.recordBook(w.posts).flatMap((t) => t.classes.map((c) => c.lap.id))
  eq('by pace: the records first', pace.slice(0, stand.length).map((p) => p.id).sort(), stand.sort())
  if (!pace.every((p, i) => !i || p.offRecord >= pace[i - 1].offRecord)) fail('social: by pace, not in order')
  // a lap shared while the list is open moves nothing on the next page
  const fresh = { ...w.posts[0], id: 'zz', createdAt: w.posts[0].createdAt + 1 }
  eq('a new lap shifts no page', ids(Q.pageOf(Q.feedOf([fresh, ...w.posts], {}), Q.pageOf(Q.feedOf(w.posts, {}), null, 8).next, 8).items), ids(w.posts.slice(8, 16)))
  eq('search, however it is typed', [['Jürgen Müller', 'muller'], ['Jürgen Muller', 'MÜLLER'], ['Große Straße', 'strasse'], ['Grosse Strasse', 'Straße'], ['Søren Ødegård', 'odegard'], ['Łukasz Żółty', 'lukasz zolty'], ['Þór Æsir', 'aesir'],
    ['İlker Işık', 'isik'], ['Ｍｉｋａ', 'mika'], ['mika_m', '@Mika'], ['Сергей Йолкин', 'иолкин'], ['Νίκος', 'ΝΙΚΟΣ'], ['Νίκος', 'νικοσ'], ['佐藤 健', '健'], ['ガレージ', 'ｶﾞﾚｰｼﾞ'], ['김민준', '민준'], ['Müller', 'mueller'], ['Mueller', 'Müller'], ['Mueller', 'muller'], ['Jörg Weiß', 'joerg weiss'], ['Søren Ågård', 'aagaard'], ['Martin Ødegård', 'odegaard'], ['Martin Ødegård', 'oedegaard'], ['Manuel', 'el'], ['Mu\u0308ller', 'mueller'], ['Straße', 'strase']].map(([a, b]) => Q.matches(a, b)),
    [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 2, 2, 0, 2, 2, 2, 2, 1, 2, 0])
  eq('but a name is one of its kind by its letters', [Q.plain('Straße') === Q.plain('Strasse'), Q.plain('Müller') === Q.plain('Muller')], [false, true])
  eq('search', [['Björn Åke', 'bjorn'], ['Björn Åke', ' AKE '], ['Björn Åke', 'orn'], ['Björn Åke', 'x'], ['a', '']].map(([a, b]) => Q.matches(a, b)), [2, 2, 1, 0, 2])
  const F = await import('../social/filters.ts')
  eq('filters', ['', 'track=q&class=Junior&cond=Wet&when=7d&video=1&sort=pace', 'sort=pace&class=Junior', 'class=Rocket&when=9y&video=2&sort=x&x=1'].map((s) => F.writeFilters(F.readFilters(s))), ['', 'track=q&class=Junior&cond=Wet&when=7d&video=1&sort=pace', 'class=Junior&sort=pace', ''])
  eq('my page\'s tabs', ['#/me?laps', '#/me?saved', '#/me?privacy', '#/me?x', '#/me?progress', '#/me?goals', '#/u/a?progress', '#/u/a?goals'].map((h) => RT.parseRoute(h)), [{ page: 'me', tab: 'laps' }, { page: 'me', tab: 'saved' }, { page: 'me', tab: 'privacy' }, { page: 'me' }, { page: 'me', tab: 'progress' }, { page: 'me', tab: 'goals' }, { page: 'user', handle: 'a', tab: 'progress' }, { page: 'user', handle: 'a' }])
  // WEB-119: what is counted of a driver's laps, and a time as typed.
  {
    const ST = await import('../social/strive.ts'), lap = (id, lapTimeS, d) => ({ id, lapTimeS, createdAt: new Date(2026, 5, d, 12).getTime(), conditions: 'Dry', timed: 3 })
    eq('a lap time typed', ['47.2', '47,2', ' 1:02.345 ', '47', '0:47.200', '1:75', '1:5', '47.2345', 'x', '', '0', '-4', '1:'].map(ST.readTime), [47.2, 47.2, 62.345, 47, 47.2, null, null, null, null, null, null, null, null])
    const l = [lap('a', 50, 1), lap('b', 51, 1), lap('c', 49, 3), lap('d', 49, 4), lap('e', 48.5, 9)], c = ST.climbOf(l)
    // Whom one follows went past (SRV-101): from when they were followed on, once; a pinned one as a rival.
    const face = (id) => ({ id, handle: id, name: id }), done = (id, who, lapTimeS, d) => ({ ...lap(id, lapTimeS, d), author: face(who), track: { id: 't', name: 'T' }, vehicleClass: 'Rental', visibility: 'public' }), on = (d) => new Date(2026, 5, d).getTime()
    const past = (rivals, follows) => ST.withOwn([], face('me'), [done('m', 'me', 50, 1), done('p', 'ann', 49, 2), done('q', 'ann', 48, 3), done('r', 'bo', 49.5, 4), done('s', 'bo', 49.2, 5)], [], new Map(rivals), () => false, new Map(follows)).map((i) => [i.by.id, !!i.followed])
    eq('whom I follow, ahead of me', [past([], []), past([], [['ann', on(3)], ['bo', on(3)]]), past([['bo', on(4)]], [['bo', on(1)]]), past([['bo', on(6)]], [['bo', on(1)]])], [[], [['r', true]], [['r', false]], [['r', true]]])
    const near = [[49.98, 49.95, 48.5, 48], [49, 48]].map((l) => ST.withOwn([], face('me'), [done('m', 'me', 50, 1), ...l.map((s, i) => done(`n${i}`, 'ann', s, 2 + i))], [], new Map(), () => false, new Map([['ann', on(1)]])).map((i) => i.by.id).sort())
    eq('level with me, and then ahead: both are told, and nothing after', near, [['n0', 'n2'], ['n0']])
    const DW = await import('../days/when.ts'), hour = (d, h) => new Date(2026, 11, d, h).getTime()
    eq('a day that is over', [DW.over('2026-12-20', '09:00', hour(20, 12)), DW.over('2026-12-20', '09:00', hour(20, 13)), DW.over('2026-12-20', undefined, hour(20, 23)), DW.over('2026-12-20', undefined, hour(21, 0)), DW.over('2026-12-20', '22:00', hour(21, 1))], [false, true, false, true, false])
    const SH = await import('../social/shelves.ts')
    eq('what clubs say is on the shelf of talk, and what has no part is always shown', [SH.shelfOf('club'), SH.shelfOf('like'), SH.shelfOf('notice'), SH.isQuiet('notice', new Set(SH.PARTS)), SH.isQuiet('club', new Set(['talk'])), SH.isQuiet('like', new Set(['laps']))], ['talk', 'laps', 'who', false, false, true])
    eq('the steps of a driver', [c.steps.map((s) => s.id), c.gainedMs, c.days, c.timed], [['a', 'c', 'e'], 1500, 4, 15])
    // One's own page (SRV-103): against the first lap in the same conditions, by the day it was driven where that is told, and never a day of posting called one of driving.
    const CM = await import('../social/came.ts'), DO = await import('../social/dayOf.ts'), D = 864e5, own = (id, lapTimeS, at, conditions = 'Dry', droveOn) => ({ id, lapTimeS, createdAt: D * (20000 + at), conditions, timed: 1, ...(droveOn ? { droveOn } : {}) }), alike = (...x) => CM.firstAlike(x)?.id ?? null
    eq('the first in the same conditions, on another day', [alike(own('w', 70, 1, 'Wet'), own('a', 62, 2), own('b', 60, 3)), alike(own('w', 70, 1, 'Wet'), own('b', 60, 3)), alike(own('a', 62, 3), own('b', 60, 3)), alike(own('b', 60, 1), own('a', 62, 3))], ['a', null, null, null])
    eq('...by the day of driving', [alike(own('b', 61, 1, 'Dry', '2024-09-20'), own('a', 62, 8, 'Dry', '2024-08-02')), alike(own('a', 62, 8, 'Dry', '2024-08-02'), own('b', 61, 8, 'Dry', '2024-09-20'))], ['a', 'a'])
    eq('a day of posting is called so', [/^Shared /.test(DO.dayOf(own('a', 62, 1)).said), /Shared/.test(DO.dayOf(own('a', 62, 1, 'Dry', '2024-08-02')).said)], [true, false])
    // A lap's corners held against another's (SRV-103): slower, as quick, quicker, unknown; the last corner by name; what is won back on the way out is no loss to mend.
    {
      const CS = await import('../social/cornerSays.ts'), part = (corner, a, b, c, k, n) => ({ name: corner ? `C${corner}` : 'way', ...(corner ? { corner } : {}), from: k / n, to: (k + 1) / n, ms: [a, b, c], level: corner ? [100, 100, 100] : [70, 70, 70] })
      const at = (n, k, all) => ({ n, left: true, turnDeg: 90, enter: k / all, apex: (k + 0.5) / all, exit: (k + 1) / all, part: k, laps: Array.from({ length: 3 }, () => ({ entry: 20, min: 15, exit: 18, brakeM: 20, offM: null })) }), lap = { lap: { lengthM: 900, t: [0, 30], speed: [25, 25], x: [0, 900], y: [0, 0] }, warp: [0, 1], real: true }
      const of = (rows, holes = []) => { const parts = [], n = 2 * rows.length + 1; rows.forEach(([d, e], i) => { parts.push(part(0, 1000, 1000, 1000, 2 * i, n)); parts.push(part(i + 1, 2000, 2000 - d, 2000 - e, 2 * i + 1, n)) }); parts.push(part(0, 1000, 1000, 1000, n - 1, n)); return { laps: [lap, lap, lap], parts, corners: rows.map((_, i) => at(i + 1, 2 * i + 1, n)), spans: [{ brake: [], coast: [], holes }, { brake: [], coast: [], holes: [] }, { brake: [], coast: [], holes: [] }], unsteady: [0, 0, 0], asks: [0, 0, 0] } }
      const w = of([[270, 0], [-150, 40], [20, -210]]), v = CS.verdicts(w)
      eq('each corner against the quickest lap', v.map((x) => [x.is, CS.verdictSaid(x, 'Mika').replace('\u00a0', ' '), CS.sinceSaid(x, 'your lap before').replace('\u00a0', ' ')]), [['lose', '0.27 s slower', ''], ['gain', '0.15 s quicker', ''], ['level', 'As quick as Mika', '0.21 s quicker than your lap before']])
      const say = (w, s) => CS.lapSaid(w, 'Mika', 40 + s, 40).replaceAll('\u00a0', ' '), five = of(Array(5).fill([60, 0])), out = of([[300, 0], [0, 0]]), hole = of([[0, 0], [0, 0]], [[2.1 / 5, 2.9 / 5]])
      out.parts[2].ms = [1000, 1290, 1000]; hole.parts[2].ms = [1600, 1000, 1000]
      eq('...all of it in words, the whole gap first', say(w, 0.49), '0.490 s slower than Mika. Lost in C1 (0.27 s). Won in C2 (0.15 s). As quick in C3, the last.')
      const short = (w, s, gap = false) => CS.shortSaid(w, 'Mika', 40 + s, 40, gap).replaceAll('\u00a0', ' ')
      eq('on the first screen: where the most is lost, and the last corner', [short(w, 0.49), short(w, 0.49, true), short(five, 0.3), short(of([[20, 0], [-30, 0]]), -0.01), short(of([[-200, 0], [-20, 0]]), -0.2), short(of([[270, 0], [0, 0], [300, 0]]), 0.6), short(of([[270, 0], [-150, 0]]), 0.12)],
        ['Lost most in C1 (0.27 s) to Mika. Last corner: as quick.', '0.490 s slower than Mika. Lost most in C1 (0.27 s). Last corner: as quick.', 'A little lost all along the lap to Mika, in no one corner. Last corner: as quick.', 'As quick as Mika in every corner.', 'Nowhere slower than Mika, and quicker in C1 (0.20 s). Last corner: as quick.', 'Lost most in C3, the last (0.30 s) and C1 (0.27 s) to Mika.', 'Lost most in C1 (0.27 s) to Mika. Last corner: 0.15 s quicker.'])
      // What a second reader found untrue: a corner won back, one that nobody saw, and more on a straight than in any corner.
      const road = (rows, k, ms, holes) => { const x = of(rows, holes); x.parts[k].ms = [1000, 1000 - ms, 1000]; return x }, seen = [[1.1 / 5, 1.9 / 5]], every = [[0, 1]]
      eq('...and nothing that is not so', [short(out, 0.01), short(road([[0, 0], [300, 0]], 4, -290), 0.01), short(road([[-200, 0], [0, 0]], 2, 500), 0.3, true), short(road([[0, 0], [0, 0]], 2, 600), 0.6), short(road([[120, 0], [0, 0]], 2, 600), 0.72), short(of([[0, 0], [0, 0]], seen), 0), short(of([[0, 0], [0, 0]], every), 0, true)],
        ['As quick as Mika in the end. Last corner: as quick.', 'As quick as Mika in the end. Last corner: slower, but quicker out.', '0.300 s slower than Mika. Lost most after C1 (0.50 s). Last corner: as quick.', 'Lost most after C1 (0.60 s) to Mika. Last corner: as quick.', 'Lost most after C1 (0.60 s) and in C1 (0.12 s) to Mika. Last corner: as quick.', 'As quick as Mika in every corner with GPS.', 'The same time as Mika. No GPS in its corners.'])
      eq('...a little in every corner is not "as quick"', say(five, 0.3).startsWith('0.300 s slower than Mika. ') && say(five, 0.3).length > 60, true)
      eq('...two that are level everywhere', say(of([[20, 0], [-30, 0]]), -0.01), '0.010 s quicker than Mika, too close for GPS to be sure. As quick in every single corner.')
      eq('...what is won back on the way out is said with its corner', [/C1 \(0\.30 s\)/.test(say(out, 0.01)), /between the corners/.test(say(out, 0.01))], [true, false])
      eq('...nothing of a way without GPS', /between the corners/.test(say(hole, 0.6)), false)
      eq('...where a lap has no GPS nothing is said', CS.verdicts(of([[270, 0], [0, 0], [300, 0]], [[1.1 / 7, 1.9 / 7]])).map((x) => x.is), ['blind', 'level', 'lose'])
    }
    eq('a slower lap is no step', [ST.climbOf(l.slice(0, 2)).best.id, ST.climbOf(l.slice(0, 2)).gainedMs], ['a', 0])
    eq('the best when each lap was shared', [...ST.bestThen(l, c)].map((r) => r.map((x) => x.id)), [['e', 'e'], ['d', 'c'], ['c', 'c'], ['b', 'a'], ['a', 'a']])
    // WEB-134: once over the laps, however many: each is looked at a fixed number of times.
    const many = Array.from({ length: 5000 }, (_, i) => lap(`l${i}`, 60 - i / 1000, 1 + i / 500)), at = { n: 0 }
    const told = new Proxy(many, { get: (t, k) => { at.n++; return Reflect.get(t, k) } }), climb = ST.climbOf(many), seen = [...ST.bestThen(told, climb)]
    eq('5000 laps, each a step', [seen.length, seen.every(([a, b]) => a === b), at.n <= 3 * many.length], [5000, true, true])
    const cmp = { rows: [100, -300, 69, -70, 5].map((dMs, i) => ({ n: i + 1, dMs, levelMs: 100 })), straightsMs: -500, straightsLevelMs: 140, lapMs: -696 }
    eq('the parts of two laps', ST.partsBetween(cmp), [{ name: 'Straights', ms: -500 }, { name: 'C2', ms: -300 }, { name: 'C1', ms: 100 }, { name: 'The rest', ms: 4 }])
    eq('level laps name no part', ST.partsBetween({ rows: [{ n: 1, dMs: 40, levelMs: 100 }], straightsMs: -20, straightsLevelMs: 140, lapMs: 20 }), [{ name: 'All of the lap', ms: 20 }])
    eq('the corners a best loses in', ST.cornersLost(cmp), [{ n: 1, ms: 100 }])
  }
  // WEB-131: what the share sheet starts from, and the caption it offers: this lap beside the best of the last recording shared there.
  {
    const P = await import('../social/prefill.ts'), lap = (id, lapTimeS, d, more = {}) => ({ id, lapTimeS, createdAt: d, vehicleClass: 'Rental', conditions: 'Dry', visibility: 'public', ...more })
    eq('who sees the next lap', [['public'], ['public', 'private'], ['followers', 'public'], ['private', 'followers'], ['followers', 'private']].map((a) => P.audience(...a)), ['public', 'private', 'followers', 'private', 'private'])
    const mine = [lap('a', 47.2, 1), lap('b', 47.6, 2), lap('c', 46, 0), lap('now', 40, 9)], from = new Map([['a', 'r1'], ['b', 'r1'], ['c', 'r0'], ['now', 'r2']])
    const say = (more = {}, l = mine) => P.captionOf({ lapTimeS: 46.812, maxSpeed: 20, laps: 0, vehicleClass: 'Rental', conditions: 'Dry', visibility: 'public', ...more }, l, from, 'r2')
    eq('the caption offered', [say(), say({ laps: 12 }), say({ lapTimeS: 47.25 }), say({ lapTimeS: 47.8 }), say({}, []), say({}, [mine[3]])],
      ['0:46.812, 0.4 s quicker than last time here', '12 laps, the best 0:46.812, 0.4 s quicker than last time here', '0:47.250, level with last time here', '0:47.800, 0.6 s slower than last time here', '0:46.812, top speed 72 km/h', '0:46.812, top speed 72 km/h'])
    // In the wet, in another class, or to people who may not see the lap it is held to: nothing is compared.
    eq('a caption with nothing to hold it to', [say({ conditions: 'Wet' }), say({ vehicleClass: 'Car' }), say({}, [lap('a', 47.2, 1, { visibility: 'private' })]), say({ visibility: 'private' }, [lap('a', 47.2, 1, { visibility: 'private' })])].map((t) => /last time/.test(t)), [false, false, false, true])
    for (const p of w.posts.slice(0, 40)) if (P.trackOfLine(p.trace, w.tracks)?.id !== p.track.id) fail(`social: ${p.id} is not known by its line`)
  }
  eq('routes with a question', ['#/?class=Junior', '#/following?sort=pace', '#/search?q=a%20b', '#/search', '#/activity', '#/activity/x', '#/track/q?x=1'].map((h) => RT.parseRoute(h)),
    [{ page: 'home', scope: 'everyone', q: 'class=Junior' }, { page: 'home', scope: 'following', q: 'sort=pace' }, { page: 'search', q: 'a b' }, { page: 'search', q: '' }, { page: 'activity' }, { page: 'lost' }, { page: 'track', id: 'q', q: 'x=1' }])
  eq('routes of WEB-112', ['#/explore', '#/explore/x', '#/vs/a/b%2Fc', '#/vs/a', '#/vs/a/b/c', '#/track/q'].map((h) => RT.parseRoute(h)), [{ page: 'explore' }, { page: 'lost' }, { page: 'vs', a: 'a', b: 'b/c' }, { page: 'lost' }, { page: 'lost' }, { page: 'track', id: 'q' }])
  // ...and what others did about a lap of one's own: each reaction once, at its time, the same whenever it is asked
  const reactions = { ...await import('../social/reactions.ts'), ...await import('../social/items.ts') }, R = { ...reactions, trickle: (...a) => { const g = reactions.trickle(...a); for (;;) { const s = g.next(); if (s.done) return s.value } } }, t0 = Date.UTC(2026, 11, 22), base = w.posts.find((p) => p.track.id === 'quillmere' && p.vehicleClass === 'Rental') ?? w.posts[0]
  const own = { ...base, id: 'u-1', author: { id: 'me' }, lapTimeS: 20, createdAt: t0, likeCount: 0 }
  const by = (min) => R.trickle([own], w.posts, w.users, t0 + min * 6e4), ours = (c) => /^(s-)?u-1$/.test(c.postId), count = (r) => [r.likes.length, r.comments.filter(ours).length, r.follows.length, r.laps.length]
  const later = by(1e5), when = new Map(w.posts.map((p) => [p.id, p.createdAt]))
  // WEB-219: threads stand on the sample laps from before; none is older than its lap, or of a time to come
  if (!by(1.9).comments.every((c) => ours(c) || (c.createdAt > when.get(c.postId) && c.createdAt <= t0 + 1.9 * 6e4))) fail('social: a comment before its lap, or before its time')
  eq('nothing before its time', count(by(1.9)), [0, 0, 2, 0])
  if (!(later.likes.length >= 3 && count(later).slice(1).join() === '1,3,1' && new Set(later.likes.map((l) => l.user.id)).size === later.likes.length)) fail(`social reactions: ${count(later)}`)
  eq('the same again', JSON.stringify(by(1e5)), JSON.stringify(later))
  for (const m of [3, 9, 13, 60]) if (!by(m).likes.every((l) => later.likes.some((k) => k.at === l.at && k.user.id === l.user.id && l.at <= t0 + m * 6e4))) fail(`social reactions at ${m} min`)
  const acts = R.itemsOf('me', [own, ...later.laps, ...w.posts], [...w.comments, ...later.comments.filter(ours)], later.likes, later.follows, () => true, [], () => false)
  const beat = acts.filter((i) => i.kind === 'beaten')
  if (!(beat.length === 1 && beat[0].by.id === later.laps[0].id && beat[0].by.lapTimeS < 20 && beat[0].lap.id === 'u-1' && acts.length === count(later).reduce((a, b) => a + b) && acts.every((a, i) => !i || a.at <= acts[i - 1].at))) fail(`social activity: ${JSON.stringify(beat)}, ${acts.length} items`)
  // WEB-111: closed after 9 minutes, it is answered by nobody later on
  const ended = R.trickle([own], w.posts, w.users, t0 + 1e5 * 6e4, new Map([['u-1', t0 + 9 * 6e4]]))
  eq('nothing after it was closed', [ended.likes, ended.comments, ended.laps].map((l) => JSON.stringify(l)), [by(9).likes, by(9).comments, by(9).laps].map((l) => JSON.stringify(l)))
  // WEB-148: a lap is answered only where it was the quickest of its class there when the answer came: held to the plain count, over
  // many laps of one's own among the sample's; and `next` is the first moment at which anything more is said.
  {
    const mine = Array.from({ length: 300 }, (_, i) => { const q = w.posts[(7 * i) % w.posts.length]; return { ...q, id: `u-${i}`, author: { id: 'me' }, createdAt: w.posts.at(-1).createdAt + ((i * 7919) % 300) * 5 * 6e4, lapTimeS: Math.round(q.lapTimeS * (1.02 - (((i * 31) % 97) / 97) * 0.08) * 1000) / 1000 } })
    const end = Math.max(...mine.map((p) => p.createdAt)) + 1e9, all = R.trickle(mine, w.posts, w.users, end), laps = [...mine, ...w.posts, ...all.laps], answered = new Set(all.laps.map((l) => l.id))
    for (const p of mine) {
      const at = p.createdAt + 12 * 6e4, there = laps.filter((q) => q.track.id === p.track.id && q.vehicleClass === p.vehicleClass)
      const due = there.some((q) => w.posts.includes(q)) && there.every((q) => q === p || q.createdAt >= at || q.lapTimeS > p.lapTimeS)
      if (due !== answered.has(`s-${p.id}`)) fail(`social: ${p.id} is ${due ? 'not ' : ''}answered`)
    }
    if (answered.size < 5) fail(`social: ${answered.size} laps answered`)
    let now = t0 - 1, steps = 0
    for (let r = by((now - t0) / 6e4); Number.isFinite(r.next); steps++) {
      const before = by((r.next - 1 - t0) / 6e4)
      eq('nothing more is said before `next`', count(before), count(r))
      now = r.next
      r = by((now - t0) / 6e4)
      if (steps > 40) fail('social: `next` has no end')
    }
    eq('all has been said after the last `next`', count(by((now - t0) / 6e4)), count(later))
  }
  const CK = await import('../social/checks.ts')
  for (const p of w.posts) if (!CK.traceHolds(p.trace, p.lapTimeS) || !CK.traceHolds(full.get(p.id)(), p.lapTimeS, true) || CK.traceHolds(p.trace, p.lapTimeS - 0.001) || CK.traceHolds({ ...p.trace, lat: 1 }, p.lapTimeS)) fail(`social ${p.id}: held to its own trace`)
  eq('a slower lap is not answered', R.trickle([{ ...own, lapTimeS: 999 }], w.posts, w.users, t0 + 1e10).laps.length, 0)
  eq('nor one on a track of one\'s own', R.trickle([{ ...own, track: { ...own.track, id: 'u-t' } }], w.posts, w.users, t0 + 1e10).laps.length, 0)
  // WEB-105: speeds as the desktop prints them in either unit (units.format_speed), and burnt into a video
  const FM = await import('../app/format.ts'), OV = await import('../export/overlay.ts')
  const speeds = JSON.parse(readFileSync(join(web, 'src', 'analysis', 'fixtures', 'mapline.json'), 'utf8')).units
  const burnt = () => {
    const said = [], ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'measureText' ? () => ({ width: 10 }) : k === 'fillText' ? (s) => said.push(s) : () => {}), set: (o, k, v) => ((o[k] = v), true) })
    OV.drawOverlay(ctx, 1280, 720, { lapN: 2, lapElapsedS: 1, lapTimeS: 40, speedMs: 27.5, isBest: true, trackX: [], trackY: [], markerX: 0, markerY: 0 })
    return said.join('')
  }
  for (const mph of [false, true]) {
    FM.setUnits(mph)
    for (const [v, km, mi, mi1] of speeds) {
      eq(`${v} km/h`, `${FM.kmh(v / 3.6)} ${FM.U.speed}`, mph ? mi : km)
      if (mph) eq(`${v} km/h, one decimal`, `${FM.kmh(v / 3.6, 1)} ${FM.U.speed}`, mi1)
    }
    eq('a length', FM.metres(697), mph ? '2287 ft' : '697 m')
    if (!burnt().includes(mph ? '62mph' : '99km/h')) fail(`units: the overlay prints ${burnt()}`)
  }
  FM.setUnits(false)
  console.log(`social: filters, order and pages as counted; ${acts.length} reactions to one lap, each at its time; ${speeds.length} speeds string-equal to the desktop's in km/h and mph`)
  // WEB-107: every sample lap against its track's record, corner by corner. The rows and the straights are the lap's
  // Δ to the millisecond; a row is what the page's own Δ moves by across the corner; and a lap's corners are its own,
  // whatever it is compared with. WEB-109: found on the track's outline, so every lap of a track has the same, in place.
  const WK = await import('../compare/work.ts'), CW = await import('../social/cornerWork.ts'), LN = await import('../social/learn.ts'), found = {}
  let nRows = 0, nBrakes = 0, apart = 0, near = 0, stray = 0
  for (const [id, f] of full) {
    const p = w.posts.find((q) => q.id === id), rec = Q.rankLaps(w.posts.filter((q) => q.track.id === p.track.id))[0].post, a = f(), b = full.get(rec.id)(), line = w.tracks.find((t) => t.id === p.track.id).outline
    const { corners, compared: c } = CW.compareLaps(a, b, line)
    eq(`${id}: its corners alone`, CW.cornersOf(a, line), corners)
    eq(`${id}: rows + straights`, c.rows.reduce((s, r) => s + r.dMs, 0) + c.straightsMs, Math.round(1000 * p.lapTimeS) - Math.round(1000 * rec.lapTimeS))
    // WEB-205: matched by place, so each lap has them where it was there, a little further on or back than another
    const first = (found[p.track.id] ??= corners)
    eq(`${id}: the track's corners`, corners.map((k) => k.n), first.map((k) => k.n))
    corners.forEach((k, i) => { for (const at of ['enter', 'apex', 'exit']) if (Math.abs(k[at] - first[i][at]) * p.trace.lengthM > 4) fail(`social ${id}: C${k.n}'s ${at} is at ${k[at]}, on another lap ${first[i][at]}`) })
    // ...and they are where this lap itself turns: its own corners, found on its line alone, have their apexes there
    for (const k of CW.cornersOf(a)) { const off = Math.min(...corners.map((q) => Math.abs(q.apex - k.apex))) * p.trace.lengthM; if (off < 12) near = Math.max(near, off); else stray++ }
    const delta = Q.deltaTo(a, WK.compareMany({ laps: [a, b], ref: 0, outline: line }).laps[1].lap)
    c.rows.forEach((r, i) => {
      if (!(r.n === i + 1 && r.enter < r.apex && r.apex < r.exit && r.enter >= (i ? c.rows[i - 1].exit : 0) && r.exit <= 1)) fail(`social ${id}: C${r.n} is at ${r.enter} ${r.apex} ${r.exit}`)
      apart = Math.max(apart, Math.abs(r.dMs / 1000 - (Q.atFraction(delta, r.exit) - Q.atFraction(delta, r.enter))))
      for (const v of [r.a, r.b]) {
        if (!(v.min <= v.entry + 1e-9 && v.min <= v.exit + 1e-9 && v.min > 4)) fail(`social ${id}: C${r.n}'s speeds: ${JSON.stringify(v)}`)
        if (v.brakeM !== null) { nBrakes++; if (!(v.brakeM > 0 && v.brakeM < 120)) fail(`social ${id}: C${r.n}: brakes ${v.brakeM} m before the apex`) }
      }
      nRows++
    })
  }
  if (apart > 0.012) fail(`social: a corner's row is ${apart} s from the Δ strip`)
  if (nBrakes < nRows) fail(`social: ${nBrakes} brake points in ${nRows} corners of two laps`)
  eq('the corners of each track', Object.entries(found).map(([t, n]) => `${t} ${n.length}`).sort(), ['cinder-point 11', 'corrie-pass 8', 'dustbowl-nine 9', 'gantry-harbour 10', 'hangar-six 7', 'lantern-yard 6', 'marrow-bay 8', 'quillmere 8', 'sallow-fen 11', 'tinder-hollow 9'])
  // WEB-207: the laps are driven wide, in and wide again, so a lap's own line has fewer corners than its track: its corners are always looked for on the track's.
  // a track the user added has a lap's trace for its outline, whose ends are a few metres apart: that adds no corner
  for (const t of w.tracks) for (const gapM of [1, 2, 3]) for (const p of w.posts.slice(0, W.POSTS).filter((q) => q.track.id === t.id)) {
    const o = p.trace.x.slice(0, -1).map((x, i) => [x + (gapM * i) / 200, p.trace.y[i] - (gapM * i) / 200]), n = CW.cornersOf(full.get(p.id)(), o).length, shut = CW.cornersOf(full.get(p.id)(), p.trace.x.slice(0, -1).map((x, i) => [x, p.trace.y[i]])).length
    if (Math.abs(n - shut) > 1) fail(`social: ${p.id}'s line, ${gapM} m open, has ${n} corners, shut ${shut}`)
  }
  // WEB-109: a session's figures are the analysis app's own; the sample ones hold together
  const SL = await import('../social/counted.ts'), NP = await import('../analysis/np.ts')
  const daysOf = w.posts.filter((p) => p.session)
  eq('sample sessions', daysOf.map((p) => p.id), ['s2', 's6', 's11', 's18'])
  for (const p of daysOf) {
    const { laps, bestN } = p.session, clean = laps.filter((l) => !l.off).map((l) => l.timeS), c = SL.countLaps(p.session), off = (a, b) => Math.abs(a - b) > 1e-9
    if (laps.some((l, i) => l.n !== i + 1 || Math.round(1000 * l.sectorsS.reduce((a, b) => a + b, 0)) !== Math.round(1000 * l.timeS))) fail(`social ${p.id}: its laps ${JSON.stringify(laps)}`)
    if (laps[bestN - 1].timeS !== p.lapTimeS || Math.min(...clean) !== p.lapTimeS) fail(`social ${p.id}: lap ${bestN} is not its best`)
    if (off(c.medianS, NP.median(clean)) || off(c.spreadS, NP.median(clean) - p.lapTimeS) || off(c.sigmaS, NP.sigma(clean)) || c.of !== clean.length) fail(`social ${p.id}: ${JSON.stringify(c)}`)
    const [lo, hi] = SL.rangeOf(p.session)
    if (lo !== p.lapTimeS || hi < c.medianS || hi > Math.max(...laps.map((l) => l.timeS))) fail(`social ${p.id}: the chart from ${lo} to ${hi}`)
  }
  eq('two laps have no spread', SL.countLaps({ bestN: 1, laps: [{ n: 1, timeS: 40 }, { n: 2, timeS: 41 }] }), { bestS: 40, medianS: 40.5, spreadS: null, sigmaS: null, of: 2 })
  eq('laps that all left the line count, as in the app', SL.countLaps({ bestN: 2, laps: [{ n: 1, timeS: 41, off: true }, { n: 2, timeS: 40, off: true }] }).medianS, 40.5)
  eq('a session\'s address', ['#/session/a%2Fb', '#/session', '#/session/a/b'].map((h) => RT.parseRoute(h)), [{ page: 'session', id: 'a/b' }, { page: 'lost' }, { page: 'lost' }])
  const straight = { lengthM: 400, ...flat(10), x: flat(10).t.map((_, i) => 2 * i), y: flat(10).t.map(() => 0) }
  eq('no corner on a straight', CW.compareLaps(straight, straight), { corners: [], compared: { rows: [], straightsMs: 0, straightsLevelMs: 140, lapMs: 0, lapLevelMs: 70, rest: 'Spread over the lap' } })
  // ...and the sentence, on rows typed by hand: n, Δ ms (this lap - yours), then min km/h and brake metres of each
  // How two passes differ is Compare's to say (compare/check.ts holds its limits): here all from 3 m and 1 km/h on is told of.
  const passesTold = (r) => { const by = (k) => { const d = r.a[k] - r.b[k]; return Math.abs(d) >= 1 / 3.6 ? d : 0 }, m = r.a.brakeM === null || r.b.brakeM === null ? 0 : r.a.brakeM - r.b.brakeM; return { ...r, is: { brakeM: Math.abs(m) >= 3 ? m : 0, entry: by('entry'), min: by('min'), exit: by('exit') } } }
  const row = (n, dMs, ka, kb, ba, bb) => passesTold({ n, dMs, levelMs: 100, a: { entry: 20, min: ka / 3.6, exit: 15, brakeM: ba }, b: { entry: 20, min: kb / 3.6, exit: 15, brakeM: bb } })
  const you = { is: 'b', name: 'your lap', other: 'this lap' }, me = { is: 'a', name: 'this lap', other: 'the record' }
  const say = (rows, straightsMs, who = you) => LN.takeaway({ rows, straightsMs, straightsLevelMs: 140, lapMs: straightsMs + rows.reduce((s, r) => s + r.dMs, 0), rest: 'Spread over the lap' }, who)
  const two = [row(1, -30, 60, 60, 20, 20), row(4, -220, 62, 56, 20, 26), row(9, -200, 48, 42, 15, 20)]
  eq('the sentence', say(two, -160), '0.42 s of the 0.61 s your lap loses is in two corners, C4 and C9: there this lap brakes 5–6 m later and is 6 km/h quicker at the slowest point.')
  FM.setUnits(true)
  eq('the sentence in mph', say(two, -160), '0.42 s of the 0.61 s your lap loses is in two corners, C4 and C9: there this lap brakes 17–19 ft later and is 4 mph quicker at the slowest point.')
  FM.setUnits(false)
  eq('more lost than the lap', say([row(2, 300, 50, 50, null, 9)], -100, me), 'This lap loses 0.30 s in one corner, C2, and wins 0.10 s back elsewhere.')
  eq('fewer seconds on the straights than in the corners', say([row(2, 300, 50, 50, null, 9), row(3, 250, 50, 50, 9, 9)], 400, me), '0.55 s of the 0.95 s this lap loses is in two corners, C2 and C3.')
  eq('on the straights', say([row(2, 50, 50, 51, 9, 9)], 400, me), '0.40 s of the 0.45 s this lap loses is on the straights, the braking for the corners included.')
  eq('quicker, and still', say([row(2, 100, 50, 52, 9, 9)], -300, me), 'This lap is 0.20 s quicker, but still loses 0.10 s in one corner, C2: there the record is 2 km/h quicker at the slowest point.')
  eq('level in every part, not over the lap', LN.takeaway({ rows: [row(2, 60, 50, 50, 9, 9)], straightsMs: 100, straightsLevelMs: 140, lapMs: 160, rest: 'Most of it in the last third' }, me), 'This lap loses 0.16 s, most of it in the last third.')
  eq('equal', say([row(2, 0, 50, 50, 9, 9)], 0), 'The two laps are equally quick, corner by corner.')
  eq('no corners', say([], -300), 'No corner stands out on this line, so there is nothing to split the lap by.')
  eq('the biggest loss first', LN.byLoss(two, you).map((r) => r.n), [4, 9, 1])
  const pinned = w.comments.filter((c) => c.atM !== undefined)
  if (!(pinned.length === 20 && pinned.every((c) => { const p = w.posts.find((q) => q.id === c.postId); return c.atM >= 0 && c.atM <= p.trace.lengthM && c.author.id !== p.author.id && c.createdAt > p.createdAt }))) fail(`social: pinned comments ${JSON.stringify(pinned)}`)
  console.log(`social: ${nRows} corners on ${full.size} laps against the records, the same on every lap of a track (within ${near.toFixed(1)} m of the lap's own, ${stray} apart), each lap's rows and straights its Δ to the ms, a row within ${(1000 * apart).toFixed(0)} ms of the Δ strip; ${nBrakes} brake points; ${pinned.length} pinned comments`)
  // WEB-120: "Learn this lap". No sample lap is said to have lost its GPS, or to go the other way round; one with a second
  // or more taken out of a corner is, and one turned about is; and every stretch holds its corner and both brakings.
  const LW = await import('../social/lessonWork.ts'), LE = await import('../social/lesson.ts')
  let nSteps = 0, nHoles = 0, nCut = 0
  const flip = (l) => { const end = l.t.at(-1), r = (v) => [...v].reverse(); return { ...l, t: r(l.t).map((v) => end - v), speed: r(l.speed), x: r(l.x), y: r(l.y) } }
  for (const [id, f] of full) {
    const p = w.posts.find((q) => q.id === id), rec = Q.rankLaps(w.posts.filter((q) => q.track.id === p.track.id))[0].post, a = f(), b = full.get(rec.id)(), line = w.tracks.find((t) => t.id === p.track.id).outline
    const k = LW.walkOf(b, a, line)
    if (k.lapTurned || k.mineTurned || k.holes.a.length || k.holes.b.length) fail(`learn ${id}: ${JSON.stringify([k.lapTurned, k.mineTurned, k.holes])}`)
    if (!LW.walkOf(b, flip(a), line).mineTurned || !LW.walkOf(flip(b), null, line).lapTurned) fail(`learn ${id}: turned about, it is not noticed`)
    for (const r of k.compared.rows) {
      const [from, to] = LE.stretchOf(r, b.lengthM), cut = LE.sliceOf(b, [from, to]); nSteps++
      if (!(from >= 0 && to <= 1 && from <= r.enter && to >= r.exit && (from === 0 || [r.a, r.b].every((v) => v.brakeM === null || r.apex - v.brakeM / b.lengthM > from)))) fail(`learn ${id}: C${r.n}'s stretch ${from} to ${to}`)
      const want = Q.atFraction(b.t, to) - Q.atFraction(b.t, from)
      if (cut.t[0] !== 0 || Math.abs(cut.t.at(-1) - want) > 1e-9 || Math.abs(cut.lengthM - (to - from) * b.lengthM) > 1e-9 || cut.minSpeed > r.a.min + 0.15) fail(`learn ${id}: C${r.n} cut to ${cut.lengthM} m, ${cut.t.at(-1)} s, from ${cut.minSpeed} m/s`)
      // the GPS away for 1.5 s from where the corner starts
      const l = structuredClone(b), i = Math.round(r.enter * 800); let j = i
      while (j < 800 && l.t[j] - l.t[i] < 1.5) j++
      for (const c of ['t', 'x', 'y', 'speed']) for (let q = i + 1; q < j; q++) l[c][q] = +(l[c][i] + ((l[c][j] - l[c][i]) * (q - i)) / (j - i)).toFixed({ t: 3, speed: 2 }[c] ?? 1)
      nCut++
      if (LE.blindIn([from, to], LW.holesOf(l))) nHoles++
    }
  }
  if (nHoles < 0.95 * nCut) fail(`learn: ${nHoles} of ${nCut} gaps of 1.5 s in a corner are noticed`)
  const lr = passesTold({ n: 4, enter: 0.4, apex: 0.45, exit: 0.5, left: true, turnDeg: 90, dMs: -120, levelMs: 100, a: { entry: 20, min: 15, exit: 18, brakeM: 30 }, b: { entry: 20, min: 13.6, exit: 18.3, brakeM: 37 } })
  const words = (r, me) => LE.factsOf(r, 2.5, me).map((x) => `${x.what}: ${x.text}`)
  eq('a step\'s stretch', LE.stretchOf(lr, 1000).map((v) => +v.toFixed(6)), [0.388, 0.512])
  eq('...from before the braking', +LE.stretchOf({ ...lr, enter: 0.44 }, 1000)[0].toFixed(6), 0.401)
  eq('its facts', words(lr, 'you'), ['Brakes: from 30 m before the apex; you from 37 m, 7 m earlier', 'Entry: 72 km/h; you 72, level', 'Slowest: 54 km/h; you 49, 5 slower', 'Exit: 65 km/h; you 66, 1 quicker', 'Time: 2.500 s; you 2.620 s'])
  eq('...of one lap', words(lr, null), ['Brakes: from 30 m before the apex', 'Entry: 72 km/h', 'Slowest: 54 km/h', 'Exit: 65 km/h', 'Time: 2.500 s'])
  const brk = (a, b) => LE.factsOf(passesTold({ ...lr, a: { ...lr.a, brakeM: a }, b: { ...lr.b, brakeM: b } }), 2.5, 'you')[0].text
  eq('its braking', [brk(30, 32), brk(30, 22), brk(null, 20), brk(20, null), brk(null, null)], ['from 30 m before the apex; you from 32 m, about the same place', 'from 30 m before the apex; you from 22 m, 8 m later', 'none found; you: from 20 m before it', 'from 20 m before the apex; you: none found', 'none found; you: none found'])
  eq('its first line', [-120, 80, -45, 45, 4, -4].map((dMs) => LE.leadOf({ ...lr, dMs }, 2.5, 'you')), ['You lose 0.12 s here.', 'The two laps are level here, 0.08 s apart.', ...Array(2).fill('The two laps are level here, 0.05 s apart.'), ...Array(2).fill('The two laps are level here.')])
  eq('...of one lap', LE.leadOf(lr, 2.5, null), '2.50 s from entry to exit.')
  eq('...of one\'s own two', LE.leadOf(lr, 2.5, 'your other lap'), 'Your other lap loses 0.12 s here.')
  FM.setUnits(true)
  eq('its facts in mph', words(lr, 'you').slice(0, 3), ['Brakes: from 98 ft before the apex; you from 121 ft, 23 ft earlier', 'Entry: 45 mph; you 45, level', 'Slowest: 34 mph; you 30, 4 slower'])
  FM.setUnits(false)
  eq('the library\'s addresses', ['#/library', '#/library/compare', '#/library/compare/1f.3', '#/library/compare/1f.3/2a.7', '#/library/x', '#/library/compare/a/b/c'].map((h) => RT.parseRoute(h)),
    [{ page: 'library' }, { page: 'mine', a: null, b: null }, { page: 'mine', a: '1f.3', b: null }, { page: 'mine', a: '1f.3', b: '2a.7' }, { page: 'lost' }, { page: 'lost' }])
  eq('its address', ['#/learn/a%2Fb', '#/learn/a/vs/open-2?c=4', '#/learn', '#/learn/a/vs', '#/learn/a/vs/b/c'].map((h) => RT.parseRoute(h)), [{ page: 'learn', id: 'a/b', vs: null, q: '' }, { page: 'learn', id: 'a', vs: 'open-2', q: 'c=4' }, { page: 'lost' }, { page: 'lost' }, { page: 'lost' }])
  console.log(`social: ${nSteps} steps of ${full.size} laps to learn from, each holding its corner and the braking for it; no GPS gap where there is none, ${nHoles} of ${nCut} gaps of 1.5 s noticed; a lap turned about noticed on every one`)
  // WEB-112: the best of everyone. By hand: three laps, two drivers, one corner; b is the reader. Then every class at every
  // track: whole milliseconds, each lap's parts its time, the best's parts the total, and no lap quicker anywhere.
  const SG = await import('../social/segments.ts'), TF = await import('../social/trackFilters.ts'), DC = await import('../social/discover.ts')
  const clk = (id, who, s, when) => ({ id, author: { id: who, name: who.toUpperCase() }, lapTimeS: s, createdAt: when, t: [0, s] })
  const three = [clk('1', 'a', 10, 1), clk('2', 'b', 10.5, 2), clk('3', 'b', 10.4, 3)], parts = [[3000, 4000, 3000], [2900, 4300, 3300], [3100, 4000, 3300]]
  const b3 = SG.bestOf(three, [{ n: 1 }], parts, 'b')
  eq('best of everyone', [b3.totalMs, b3.held.id, b3.segments.map((s) => [s.name, s.bestMs, s.lap.id, s.recordMs, s.mineMs, s.hiddenMs, s.mineLap.id])],
    [9900, '1', [['Line – C1', 2900, '2', 100, 0, 200, '2'], ['C1', 4000, '1', 0, 0, 0, '3'], ['C1 – line', 3000, '1', 0, 300, 0, '2']]])
  eq('my best parts', [b3.mine.lap.id, b3.mine.totalMs, b3.mine.laps], ['3', 10200, 2])
  eq('where it hides', [SG.hiding(b3), SG.hiding(SG.bestOf(three.slice(0, 2), [{ n: 1 }], parts, 'b')), SG.hiding(SG.bestOf(three, [{ n: 1 }], parts, null)), SG.hiding(SG.bestOf([three[0], three[1], clk('4', 'b', 11, 4)], [{ n: 1 }], [parts[0], parts[1], [3000, 4500, 3500]], 'b'))],
    ['Your best parts add up to a lap 0.200 s quicker than your best one: all of that is in Line – C1.', 'You have one lap in this class here. With a second one, this shows where your own best lap is hiding.', '', 'Your best lap already has your best time through every part of the track.'])
  eq('nothing to put together', [SG.bestOf([], [{ n: 1 }], [], null), SG.bestOf(three, [], [], null)], [null, null])
  // WEB-195: a lap's clock kept apart gives back every digit, or is not taken for one.
  const LC = await import('../social/clocks.ts')
  for (let k = 0; k < 200; k++) {
    const n = 2 + ((k * 37) % 1000), t = [0]
    for (let i = 1, ms = 0; i < n; i++) t.push((ms += (i * 7919 + k * 104729) % (k % 9 ? 140 : 65536)) / 1000)
    const lap = t[n - 1], c = LC.pack(t, lap)
    if (!c || JSON.stringify(LC.unpack(c, lap)) !== JSON.stringify(t)) fail(`a clock of ${n} samples does not come back as it was`)
    if (LC.unpack(c, lap + 0.001) || LC.unpack(c.slice(0, -1), lap + 1) || LC.unpack([...c], lap)) fail('a clock of another lap is taken')
  }
  eq('no clock made of it', [[0, 0.0005, 1], [0, 2, 1], [0, 70, 71], [0], [0, NaN, 1]].map((t) => LC.pack(t, t.at(-1))), [null, null, null, null, null])
  eq('nor one of another time', [LC.pack([0, 1, 2], 2.5), LC.unpack(undefined, 1) ?? null], [null, null])
  let nParts = 0, gained = 0
  for (const t of w.tracks) for (const cls of new Set(w.posts.filter((p) => p.track.id === t.id).map((p) => p.vehicleClass))) {
    const of = w.posts.filter((p) => p.track.id === t.id && p.vehicleClass === cls).reverse(), clocks = of.map((p) => ({ ...p, t: full.get(p.id)().t }))
    const { corners, ms } = CW.partsOf(t.outline, clocks.map((c) => c.t)), best = SG.bestOf(clocks, corners, ms, of[0].author.id), at = (l) => l.map((k) => k.n)
    eq(`${t.name}: the parts' corners`, at(corners), at(found[t.id]))
    ms.forEach((m, i) => { if (m.length !== 2 * corners.length + 1 || !m.every(Number.isInteger) || m.reduce((a, b) => a + b) !== Math.round(1000 * of[i].lapTimeS)) fail(`social ${of[i].id}: its parts ${m}`) })
    if (best.segments.reduce((a, s) => a + s.bestMs, 0) !== best.totalMs || best.segments.some((s, k) => ms.some((m) => m[k] < s.bestMs))) fail(`social ${t.id} ${cls}: the best of everyone is not`)
    if (best.segments.reduce((a, s) => a + s.recordMs, 0) !== Math.round(1000 * best.held.lapTimeS) - best.totalMs || best.held.id !== Q.rankLaps(of)[0].post.id) fail(`social ${t.id} ${cls}: the record's losses`)
    if (best.segments.reduce((a, s) => a + s.hiddenMs, 0) !== Math.round(1000 * best.mine.lap.lapTimeS) - best.mine.totalMs || best.segments.some((s) => s.hiddenMs < 0 || s.mineMs < 0)) fail(`social ${t.id} ${cls}: what hides`)
    // (by the clocks alone, so by distance: a lap's page, which has the lines, matches by corner and may differ by some hundredths)
    nParts += best.segments.length
    gained = Math.max(gained, Math.round(1000 * best.held.lapTimeS) - best.totalMs)
  }
  eq('no parts without a corner', CW.partsOf([[0, 0], [100, 0]], [[0, 1]]), { corners: [], ms: [] })
  eq('a leaderboard\'s address', ['class=Senior&cond=Dry&when=month', 'when=year&class=Junior', 'when=7d&class=Rocket&cond=x', ''].map((s) => TF.writeBoard(TF.readBoard(s))), ['class=Senior&cond=Dry&when=month', 'class=Junior&when=year', '', ''])
  const noon = new Date(2026, 11, 22, 12).getTime()
  eq('its periods', ['month', 'year', undefined].map((when) => TF.boardQuery({ when }, noon).since), [new Date(2026, 11, 1).getTime(), new Date(2026, 0, 1).getTime(), undefined])
  const duel = [at('1', 'a', 41, 1), at('2', 'b', 40, 2), at('3', 'a', 39, 3), at('4', 'a', 30, 4, 'Senior', 'S'), at('5', 'b', 35, 5, 'Junior', 'S'), at('6', 'c', 1, 6), at('7', 'a', 9, 7, 'Car', 'R')]
  eq('two drivers', DC.sharedTracks(duel, 'a', 'b').map((s) => [s.track.id, s.vehicleClass, s.a.id, s.b.id]), [['S', null, '4', '5'], ['T', 'Junior', '3', '2']])
  eq('who drives there', DC.regularsOf(duel.filter((p) => p.track.id === 'T')).map((r) => [r.user.id, r.laps, r.bestS]), [['a', 2, 39], ['c', 1, 1], ['b', 1, 40]])
  // WEB-111: only public laps count, no copy out of a file does, and whom the reader muted is offered nowhere, but holds what they hold
  const some = [...duel.filter((p) => p.track.id === 'T'), { ...at('8', 'b', 38, 8), visibility: 'private' }, { ...at('9', 'b', 37, 9), visibility: 'followers' }, { ...at('10', 'f', 0.5, 10), source: 'file' }]
  eq('who drives there, public laps alone', DC.regularsOf(some).map((r) => [r.user.id, r.laps]), [['a', 2], ['c', 1], ['b', 1]])
  const explored = (hides) => { const x = DC.exploreOf({ posts: some, comments: [], now: 11, saves: () => 5, tracks: [], drivers: [], hides }); return [x.records.map((r) => r.lap.id), x.near.map((p) => p.id), x.studied.map((s) => s.post.id)] }
  eq('Explore, public laps alone', explored(() => false), [['6'], ['3', '2'], ['6', '3', '2', '1']])
  // Level to the millisecond (SRV-87): the record is whoever's was first, their second one is near no record, and of another's two the first counts.
  const level = [at('1', 'a', 40, 1), at('2', 'a', 40, 2), at('3', 'b', 40, 3), at('4', 'b', 40, 4), at('5', 'c', 41, 5), at('6', 'c', 41, 6)]
  eq('Explore, with laps that are level', DC.exploreOf({ posts: level, comments: [], now: 11, saves: () => 0, tracks: [], drivers: [], hides: () => false }).near.map((p) => p.id), ['3', '5'])
  eq('Explore, with c and a muted', explored((id) => id !== 'b'), [['6'], ['2'], ['2']])
  console.log(`social: ${nParts} parts of 16 best laps of everyone, each lap's and each best's sum to the ms, up to ${gained} ms under the record`)
  // Who drove which lap where, and the words: a figure's last bit, and what is rounded from it, is not the same on every processor.
  const digest = createHash('sha256').update(JSON.stringify([w.posts.map((p) => [p.id, p.author.id, p.track.id, p.vehicleClass, p.conditions, p.caption]), w.tracks.map((t) => [t.id, t.name, t.country])])).digest('hex').slice(0, 16)
  eq('digest', digest, '94768557822cf81a')   // WEB-272: drivers have weak corners; every lap time is what it was
  // WEB-115: which track here a lap from a file belongs to. Every circuit is like itself, under any name and as another lap's outline of
  // it has it (each lap's own line, some metres off), and like no other; of two alike the one of its name.
  const LF = await import('../social/sameTrack.ts'), turned = (t) => ({ ...t, name: 'x', outline: [...t.outline].reverse() })
  let worst = 0, nearest = Infinity
  for (const t of w.tracks) {
    if (LF.trackLike({ ...t, name: 'My track' }, w.tracks) !== t || LF.trackLike(t, w.tracks.filter((k) => k !== t)) || LF.trackLike(turned(t), w.tracks)) fail(`social: ${t.id} is not like itself alone`)
    const twin = { ...t, id: 'twin', name: 'Twin' }
    if (LF.trackLike({ ...t, name: 'TWIN' }, [t, twin]) !== twin) fail(`social: two of ${t.id}, and not the one of the name`)
    for (const k of w.tracks) if (k !== t) nearest = Math.min(nearest, LF.apart(t, k) / (10 + 0.003 * t.lengthM))
  }
  for (const p of w.posts) {
    const line = { name: '', lengthM: p.trace.lengthM, outline: p.trace.x.map((x, i) => [x, p.trace.y[i]]) }
    worst = Math.max(worst, LF.apart(line, w.tracks.find((t) => t.id === p.track.id)) / (10 + 0.003 * line.lengthM))
    if (LF.trackLike(line, w.tracks)?.id !== p.track.id) fail(`social: ${p.id}'s own line is not taken for ${p.track.id}`)
  }
  // WEB-127: two laps of one's own, by the same measure: one layout, the same turned about, the same from another line, and any two tracks apart.
  const LY = await import('../social/layouts.ts'), kinds = { same: 0, turned: 0, line: 0, other: 0 }
  const says = (what, a, b, want) => { const got = LY.layouts(a, b); kinds[got]++; if (got !== want || LY.layouts(b, a) !== want) fail(`social: ${what}: ${got}, not ${want}`) }
  for (const t of w.tracks) {
    const laps = w.posts.filter((p) => p.track.id === t.id).map((p) => p.trace), [a, b] = [LY.shapeOf(laps[0]), LY.shapeOf(laps[1])], cut = Math.round(laps[1].x.length / 3)
    const from = (v) => [...v.slice(cut), ...v.slice(1, cut + 1)], l = laps[1]
    says(`two laps of ${t.id}`, a, b, 'same')
    says(`${t.id} the other way round`, a, LY.shapeOf({ ...l, x: [...l.x].reverse(), y: [...l.y].reverse() }), 'turned')
    says(`${t.id} from another line`, a, LY.shapeOf({ ...l, x: from(l.x), y: from(l.y) }), 'line')
    says(`${t.id} made longer`, a, LY.shapeOf({ ...l, lengthM: 1.2 * l.lengthM }), 'other')
    for (const k of w.tracks) if (k !== t) says(`${t.id} and ${k.id}`, a, LY.shapeOf(w.posts.find((p) => p.track.id === k.id).trace), 'other')
  }
  console.log(`social: two laps of one's own, told apart by shape: ${JSON.stringify(kinds)}`)
  console.log(`social: a lap from a file finds its track by shape: ${w.posts.length} laps' own lines, at most ${worst.toFixed(2)} of the limit from theirs; the nearest other circuit ${nearest.toFixed(1)} times it`)
  console.log(`social: seed ${W.SEED} gives the same ${w.posts.length} laps, ${w.users.length} people and ${w.tracks.length} tracks (${digest}); leaderboard, records, Δ, thirds and routes as worked by hand; ${full.size} laps in full, the analysis views' Δ equal to the lap page's (lateral to ${gs} g)`)
}

// ---- SRV-100: a record is one over somebody ----
{
  const { markOf } = await import('../social/maths.ts'), of = (kind, byS, o = {}) => ({ honour: { kind, byS, stands: true }, toRecordS: kind === 'record' ? 0 : 1, ...o })
  for (const [what, p, mark] of [
    ['over somebody', of('record', 0.2), 'record'], ['the first lap there, and others came after it', of('record', null), 'record'], ['the first lap at a new track', of('record', null, { alone: true }), null],
    ['quicker than one\u2019s own, and nobody else there', of('record', 0.2, { alone: true }), 'pb'], ['a best that is no record', of('best', 0.2), 'pb'], ['beaten since', { honour: { kind: 'record', byS: 0.2, stands: false }, toRecordS: 0.1 }, null], ['a slower lap', {}, null],
  ]) if (markOf(p) !== mark) fail(`the mark of a lap, ${what}: ${markOf(p)}, not ${mark}`)
}

// ---- WEB-332: the one thing said of a lap as it is posted, and never praise it has not earned ----
{
  const { toldOf } = await import('../social/win.ts')
  const lap = (ms, o = {}) => ({ lapTimeS: ms / 1000, levelS: 0.07, vehicleClass: 'Rental', track: { name: 'Quay' }, ...o }), at = (best, rank = 1, drivers = 1) => ({ rank, drivers, best: best && lap(best), record: null, goals: [] })
  const told = (what, p, a, text, won) => { const t = toldOf(p, a); if (t.text !== text || t.won !== won) fail(`posted, ${what}: "${t.text}"${t.won ? ', won' : ''}, not "${text}"${won ? ', won' : ''}`) }
  const rec = (byS) => ({ honour: { kind: 'record', byS, stands: true } })
  told('the first', lap(45456), at(null), 'Your first Rental lap at Quay', true)
  told('the first among others, among the first three', lap(45456), at(null, 2, 12), '2nd of 12 drivers at Quay', true)
  told('the first among others, far down', lap(45456), at(null, 11, 12), '11th of 12 drivers at Quay', false)
  told('quicker', lap(45280), at(45456), '0.176 s quicker than your best here', true)
  told('slower', lap(45456), at(45280), 'One more lap to learn from, 0.176 s off your best here', false)
  told('level, slower', lap(45468), at(45456), '0.012 s from your best here, too close for GPS to be sure', false)
  told('level, quicker', lap(45456), at(45468), '0.012 s from your best here, too close for GPS to be sure', false)
  told('the same time', lap(45456), at(45456), 'As quick as your best here', false)
  told("another's record", lap(45000, rec(0.3)), at(45456), 'New Rental record, by 0.300 s', true)
  told("level with another's record", lap(45000, rec(0.02)), at(45456), '0.020 s from the Rental record, too close for GPS to be sure', false)
  told('their own record bettered', lap(45280, rec(0.176)), at(45456), '0.176 s quicker than your best here', true)
  told('the demo', lap(45280, { demo: true }), null, 'Demo lap kept. Only you see it', false)
  told('nothing known', lap(45280), null, 'Posted', false)
}

// The cover of a lap (SRV-32): of made-up pictures, the one with the most to see above the wheel.
{
  const { COVER_W: W, COVER_H: H, seen } = await import('../cards/coverSeen.ts')
  /** Sky, then road to the wheel, then the driver; `on` paints over it. */
  const made = (on = () => null, road = 105) => { const px = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) px.set([...(on(x, y) ?? (y < 14 ? [205, 208, 212] : y < 48 ? [road, road, road] : [30, 32, 38])), 255], (y * W + x) * 4); return px }
  const kerb = (x, y) => (y >= 18 && y < 30 && x < 30 ? (((x >> 2) + (y >> 2)) % 2 ? [190, 50, 45] : [215, 215, 215]) : null), grass = (x, y) => (y >= 14 && y < 22 ? [70, 120, 55] : null)
  const bare = seen(made()), more = (what, a, b) => { if (!(a > b)) fail(`cover: ${what}: ${a.toFixed(3)} is not over ${b.toFixed(3)}`) }
  more('a kerb over bare road', seen(made(kerb)), bare)
  more('grass over bare road', seen(made(grass)), bare)
  more('bare road over nothing but the driver', bare, seen(made((x, y) => (y < 48 ? [35, 36, 42] : null))))
  more('bare road over nothing but the sky', bare, seen(made((x, y) => (y < 48 ? [205, 208, 212] : null))))
  if (seen(made((x, y) => (y >= 48 ? [220, 40, 40] : null))) !== bare) fail('cover: what lies under the words counts')
}

process.exit(failures ? 1 : 0)
