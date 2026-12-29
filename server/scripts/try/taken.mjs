// What was given and is taken back (SRV-98): one person had it on their page, and then a lap is made private, they are blocked, follow no more, leave the club, or sign out. Everything they could do about it while
// they saw it was done, and then every question that is read is asked again, by them: none of it is in any answer. With what came since rights.mjs and rights_things.mjs were made: a review nobody asked for, one put
// right, race days, "I looked", a word to each lap, what a lap of theirs did to others' records.
import { readFileSync } from 'node:fs'
import { as, done, ok, sampleDrive } from '../client.mjs'

const run = Date.now().toString(36), given = await sampleDrive(), DAY = 864e5, date = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10)
const src = readFileSync(new URL('../../src/methods.ts', import.meta.url), 'utf8').replace(/ as const/g, '').replace(/export const (\w+)/g, 'out.$1'), out = {}
new Function('out', src)(out)
const reads = [...Object.entries(out.SOCIAL).map(([m, k]) => [`social/${m}`, k]), ...[['community', out.COMMUNITY], ['more', out.MORE]].flatMap(([k, g]) => Object.entries(g).flatMap(([a, t]) => Object.entries(t).map(([m, how]) => [`${k}/${a}/${m}`, how])))].filter(([, how]) => how === 'reads').map(([p]) => p)

/** An owner, a friend who has all of it, a coach beside them, and what each made. */
async function world(w) {
  const name = (x) => `tk${w}_${x}_${run}`, word = (x) => `${x}w${w}${run}`, [owner, friend, coach] = await Promise.all(['own', 'fr', 'co'].map((x) => as(name(x)))), place = `Taken ${w} ${run}`
  const lap = (who, f, more = {}) => {
    const trace = structuredClone(given.trace)
    trace.t = trace.t.map((x) => Math.round(x * f * 1000) / 1000); trace.speed = trace.speed.map((v) => v / f); trace.minSpeed = Math.min(...trace.speed); trace.maxSpeed = Math.max(...trace.speed)
    return who.ask('social/share', { track: { name: place }, lapTimeS: trace.t.at(-1), trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more })
  }
  await Promise.all([friend, coach].map((p) => p.ask('social/follow', name('own')))); await owner.ask('social/follow', name('fr')); await friend.ask('social/follow', name('co'))
  const his = await lap(friend, 1.2), track = his.track.id, at = { track: { id: track } }
  await friend.ask('more/ties/bell', name('own'), true); await friend.ask('social/rival', name('own'), true)
  const club = await owner.ask('social/makeClub', { name: `Club ${w} ${run}`, homeTrackId: track }); await Promise.all([friend, coach].map((p) => p.ask('social/joinClub', club.id)))
  const contest = await owner.ask('social/makeChallenge', { title: `Contest ${w} ${run}`, trackId: track, vehicleClass: 'Senior', endsAt: Date.now() + DAY })
  await lap(friend, 1.19, at)
  const open = await lap(owner, 1.1, { ...at, caption: `${word('open')} @${name('fr')}` }), close = await lap(owner, 1.09, { ...at, caption: `${word('close')} @${name('fr')}`, visibility: 'followers' })
  // By the coach, about the owner's laps: what stands under them, and what is for the owner alone.
  await coach.ask('social/comment', open.id, `${word('said')} @${name('fr')}`, 10); await coach.ask('social/comment', close.id, `${word('said2')} @${name('fr')}`, 10)
  const review = (x) => ({ notes: [{ atM: 10, kind: 'try', text: word(x) }], first: 1, summary: '' })
  const offered = await coach.ask('community/reviews/reviewLap', open.id, review('offer')); await coach.ask('community/reviews/changeReview', offered.reviews[0].id, review('offer2'))
  const asked = await owner.ask('community/reviews/askReview', { postId: open.id, ask: word('ask'), to: { handles: [name('fr'), name('co')] } }), ofClub = await owner.ask('community/reviews/askReview', { postId: open.id, ask: word('askclub'), to: { clubId: club.id } })
  const told = await coach.ask('community/reviews/sendReview', asked.id, review('told')); await coach.ask('community/reviews/changeReview', told.id, review('told2'))
  // By the owner, with their laps in it.
  const set = await owner.ask('community/collections/putCollection', { title: word('set'), about: '', visibility: 'public' }); await owner.ask('community/collections/collect', set.id, open.id, true, word('each')); await friend.ask('community/collections/looked', set.id, true); await coach.ask('community/collections/looked', set.id, true)
  const paper = await owner.ask('community/analyses/postAnalysis', { a: open.id, b: his.id, title: word('paper'), text: '', notes: [], visibility: 'public' }), story = await owner.ask('community/stories/addStory', { attach: { kind: 'lap', postId: open.id }, words: word('story') })
  const talk = await owner.ask('community/messages/startThread', [name('fr')])
  await owner.ask('community/messages/send', talk.id, { text: 'Look', attach: { kind: 'compare', a: open.id, b: his.id, more: [close.id] } }); await owner.ask('community/messages/send', talk.id, { text: 'Look', attach: { kind: 'lap', postId: close.id } })
  const post = await owner.ask('more/clubs/tell', club.id, { text: word('post'), on: date(3) }), race = `rc-${run}-${w}-taken`.slice(0, 40)
  await owner.ask('more/races/put', club.id, race, [{ k: 'day', title: word('race'), on: date(0), heats: 1 }, { k: 'driver', id: 'd1', kart: '7', name: word('racer') }, { k: 'driver', id: 'd2', kart: '8', name: name('fr') }, { k: 'time', driver: 'd1', heat: 1, ms: 45678 }], crypto.randomUUID())
  const friends = await friend.ask('community/collections/putCollection', { title: `Shelf ${w}`, about: '', visibility: 'public' })
  // All that the friend can do about them.
  for (const l of [open, close]) {
    for (const [m, ...a] of [['like', l.id], ['save', l.id], ['comment', l.id, 'Mine', 20], ['tryCorner', l.id, 1, 5]]) await friend.ask(`social/${m}`, ...a)
    await friend.raw('social/setGoal', { postId: l.id }); await friend.raw('community/places/reactAt', l.id, 20, 'fire'); await friend.ask('community/collections/collect', friends.id, l.id, true, 'kept')
  }
  const mine = await friend.ask('community/reviews/reviewLap', open.id, { notes: [{ atM: 20, kind: 'try', text: 'From me' }], first: 1, summary: '' })
  await friend.raw('more/races/hand', race, (await friend.ask('social/me')).id, true)
  return { name, word, owner, friend, coach, open, close, his, track, club, contest, offered, asked, ofClub, set, paper, story, talk, post, race, friends, mine, place }
}
/** What one of these questions is asked with. */
function args(w, path, few) {
  const [, part, m] = path.split('/'), h = w.name('own'), me = w.name('fr'), laps = [w.open.id, w.close.id], c = w.club.id, t = w.track, all = [[], [h], [t]]
  const more = {
    'social/feed': [[null, { trackId: t }], [null, { trackId: t, sort: 'pace' }], [null, { scope: 'following' }], [null, { clubId: c }]], 'social/search': [[w.place], [run]], 'social/leaderboard': [[t, { vehicleClass: 'Senior' }], [t, { clubId: c }]], 'social/lapClocks': [[t, 'Senior']], 'social/userLaps': [[h, null, 100], [me, null, 100]], 'social/userFront': [[me]],
    'social/versus': [[h, me], [me, h]], 'social/club': [[c]], 'social/challenge': [[w.contest.id]], 'social/challenges': [[c]], 'social/mentionable': [[w.name('')]], 'social/user': [[me]], 'social/progress': [[me]],
    'more/circle/lapsAt': [[{ track: t }], [{ handle: h }], [{ club: c }], [{ track: t, best: 50 }], [{ boards: 50 }]], 'more/circle/lapsOf': [[laps]], 'more/circle/telemetries': [[laps]], 'more/circle/bests': [[[t]]], 'more/circle/ownBests': [[[t]]], 'more/circle/known': [[{ ties: '', people: '', own: '', fresh: '' }]], 'more/challenges/page': [[null, null], ['running', null]], 'more/challenges/like': [[w.contest.id]], 'more/challenges/missed': [[w.contest.id]],
    'more/races/of': [[c], [c, null, date(0)]], 'more/races/at': [[w.race]], 'more/clubs/faces': [[[c]]], 'more/clubs/who': [[w.post.id]], 'more/clubs/corner': [[c, 1]], 'more/clubs/came': [[c, t, 'Senior']], 'more/boards/versus': [[h, me, null]], 'more/boards/found': [[w.place], [run]], 'more/boards/near': [[t, 'Senior']], 'more/boards/board': [[t, {}]], 'more/boards/gaps': [[laps]],
    'community/reviews/reviews': [['open'], ['asked'], ['mine'], ...laps.map((l) => [{ lapId: l }])], 'community/reviews/reviewRequest': [w.offered, w.asked, w.ofClub, w.mine].map((x) => [x.id]), 'community/reviews/helped': [[me]], 'community/collections/collections': [[{ handle: h }], [me], ...laps.map((l) => [{ lapId: l }])], 'community/collections/collectionOf': [[w.set.id], [w.friends.id]], 'community/collections/shelf': [['', null], [run, null]],
    'community/analyses/analyses': [[{ aboutMe: true }], [{ trackId: t }], [{ handle: h }], ...laps.map((l) => [{ lapId: l }])], 'community/messages/thread': [[w.talk.id]], 'community/messages/messages': [[w.talk.id]], 'community/stories/some': [[[w.story.id]]], 'community/stories/story': [[w.story.id]], 'community/drivers/myDrivers': [[[h, me, w.name('co')]]],
  }[path] ?? []
  if (part === 'analyses') more.push([w.paper.id])
  if (part === 'clubs') more.push([c])
  if (part === 'days' && m === 'dayNear') more.push([[Date.now()], { track: t }], [[Date.now()], { lap: w.open.id }])
  // So often as one may, and that is with nothing.
  if (path === 'more/account/takeOut') return [[]]
  return few ? [...laps.map((l) => [l]), ...more] : [...all, ...laps.map((l) => [l]), ...more]
}
/** What a person may still have by its id alone: their own goal, message and shelf, which say that there was something and not what. */
const NOTES = new Set(['social/goals', 'more/account/takeOut', 'community/messages/messages', 'community/messages/thread', 'community/messages/threads'])
async function sweep(p, w, signs, ids = [], few = false) {
  const from = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}`, all = reads.flatMap((path) => args(w, path, few).map((a) => [path, a])), found = []
  for (let i = 0; i < all.length; i += 12) await Promise.all(all.slice(i, i + 12).map(async ([path, a]) => {
    const once = async () => { const r = await p.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': from }, body: JSON.stringify(Object.fromEntries(a.map((v, n) => [n, v]))) }); return [r.status, await r.text()] }
    let [status, text] = await once()
    // So many a minute: an answer that was held back proves nothing.
    if (text.includes('That was a lot at once')) { await new Promise((r) => setTimeout(r, 6e4 - (Date.now() % 6e4) + 500)); [status, text] = await once() }
    if (status >= 500) found.push(`${path} ${JSON.stringify(a)}: ${status} ${text.slice(0, 80)}`)
    // "There is no driver @...", of whatever was asked for.
    if (text.startsWith('{"error"')) for (const x of a) if (typeof x === 'string') text = text.replaceAll(x, '')
    for (const s of signs) if (text.includes(s)) found.push(`${s} in ${path} ${JSON.stringify(a).slice(0, 90)}`)
    if (!NOTES.has(path)) for (const [what, id] of ids) if (text.includes(id)) found.push(`the id of ${what} in ${path} ${JSON.stringify(a).slice(0, 90)}`)
  }))
  return { found: [...new Set(found)], n: all.length }
}
const say = (what, { found, n }) => { if (found.length) console.log(`     ${found.join('\n     ')}`); ok(`${what} (${n} answers)`, !found.length) }
const words = (w, ...x) => x.map(w.word), LAPS = ['open', 'close', 'said', 'said2', 'ask', 'askclub', 'told', 'told2', 'each', 'story', 'paper'], NEVER = ['offer', 'offer2']

await Promise.all([async () => { // ---- while it is theirs
  const w = await world('a'), has = await sweep(w.friend, w, words(w, ...LAPS, 'set', 'post', 'race', 'racer', ...NEVER), [['that review', w.offered.id]], true), had = new Set(has.found.map((f) => f.split(' in ')[0]))
  const not = [...LAPS, 'set', 'post', 'race', 'racer'].filter((x) => !had.has(w.word(x)))
  if (not.length) console.log(`     not read: ${not.join(' ')}`)
  ok('a friend reads what is given to them', !not.length || (not.length === 1 && not[0] === 'told'))
  say('and not what the coach wrote to its driver alone', { found: has.found.filter((f) => f.startsWith('the id of') || NEVER.some((x) => f.startsWith(w.word(x))) || /: 5\d\d /.test(f)), n: has.n })
  // ---- made private
  await Promise.all([w.open, w.close].map((l) => w.owner.ask('social/setVisibility', l.id, 'private')))
  say('laps made private are in nothing they are told any more, with all that was said of them', await sweep(w.friend, w, words(w, ...LAPS, ...NEVER), [['the lap', w.open.id], ['the lap for followers', w.close.id]]))
}, async () => { const w = await world('b')
  await w.owner.ask('social/block', w.name('fr'))
  say('nor is anything of whoever blocked them', await sweep(w.friend, w, words(w, 'open', 'close', 'said', 'said2', 'ask', 'askclub', 'told', 'told2', 'each', 'story', 'paper', 'set', 'post', ...NEVER), [['the lap', w.open.id], ['the lap for followers', w.close.id], ['the other', w.name('own')]])) }, async () => { const w = await world('c')
  await w.friend.ask('social/follow', w.name('own'), false)
  say('nor the lap for followers, once they follow no more', await sweep(w.friend, w, words(w, 'close', 'said2', ...NEVER), [['it', w.close.id]])) }, async () => { const w = await world('d')
  await w.friend.ask('social/joinClub', w.club.id, false)
  say('nor what is said in a club they left', await sweep(w.friend, w, words(w, 'askclub', 'post', 'race', 'racer', ...NEVER))) }, async () => { const w = await world('e'), had = await as(undefined, w.friend.cookie())
  await w.friend.ask('social/signOut')
  say('nor anything that is not everybody’s, to the browser they signed out of', await sweep(had, w, words(w, 'close', 'said2', 'ask', 'askclub', 'told', 'told2', 'post', 'race', 'racer', ...NEVER), [['the lap for followers', w.close.id], ['the talk', w.talk.id]])) }].map((f) => f()))

{ // ---- by its id, by somebody who never had it: as what never was
  const w = await world('f'), [other, nobody] = await Promise.all([as(w.name('x')), as()]), note = { notes: [{ atM: 10, kind: 'try', text: 'x' }], first: 1, summary: '' }, rv = w.offered.reviews[0].id, odd = []
  const own = await w.owner.ask('community/collections/putCollection', { title: 'Mine', about: '', visibility: 'private' }), R = 'community/reviews/', C = 'community/collections/'
  const ways = [[rv, 'rv-never', [['more/undo/removeReview'], ['more/undo/restoreReview'], [`${R}changeReview`, note], [`${R}markHelped`, true]]], [`${rv}-0`, 'rv-never-0', [[`${R}noteDone`, true]]],
    [w.offered.id, 'rq-never', [[`${R}reviewRequest`], [`${R}closeReview`], [`${R}sendReview`, note]]], [own.id, 'co-never', [[`${C}collectionOf`], [`${C}looked`, true], [`${C}looked`, false], [`${C}orderLaps`, [w.open.id]]]],
    [w.race, `rc-${'n'.repeat(12)}`, [['more/races/at'], ['more/races/me', 'd1', true], ['more/races/hand', 'x', true], ['more/races/drop']]], [w.post.id, 'cp-never', [['more/clubs/who'], ['more/clubs/remind'], ['more/clubs/answer', { text: 'x' }]]]]
  for (const [who, p] of [['another', other], ['nobody', nobody], ['the friend', w.friend]]) for (const [id, never, ms] of ways) for (const [m, ...a] of ms) {
    if (who === 'the friend' && [w.race, w.post.id].includes(id)) continue
    const [is, not] = await Promise.all([id, never].map(async (x) => JSON.stringify(await p.raw(m, x, ...a))))
    if (is !== not) odd.push(`${who} ${m}: ${is.slice(0, 110)} / ${not.slice(0, 110)}`)
  }
  if (odd.length) console.log(`     ${odd.join('\n     ')}`)
  ok('by its id what is not theirs is what never was', !odd.length)
  await w.owner.ask('social/setVisibility', w.open.id, 'private')
  const [is, not] = await Promise.all([w.story.id, 'st-never'].map(async (x) => JSON.stringify(await w.friend.raw('community/stories/removeStory', x))))
  if (is !== not) console.log(`     ${is} / ${not}`)
  ok('nor is there a story of a lap that was taken back', is === not && (await w.owner.ask('community/stories/some', [w.story.id])).length === 1)
  // ---- and what a figure says of somebody who blocked them
  const [a, b, c] = await Promise.all(['a', 'b', 'c'].map((x) => as(w.name(x)))), lap = (who, k) => who.ask('social/share', { track: { name: `Alone ${run}` }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: k, conditions: 'Dry', caption: '', visibility: 'public' }), first = await lap(a, 'Senior')
  const alone = async (who) => (await who.ask('social/post', first.id)).alone === true
  const was = await alone(c)
  await new Promise((r) => setTimeout(r, 20)); await lap(b, 'Senior')
  const two = await alone(c)
  await b.ask('social/block', w.name('c'))
  ok('of two drivers at a track, one of whom blocked them, the other stands there alone, as on the leaderboard', was && !two && await alone(c) && !(await alone(a)) && !(await alone(nobody)) && (await c.ask('social/leaderboard', first.track.id)).length === 1)
}
done()
