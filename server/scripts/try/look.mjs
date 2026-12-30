// One's own page and laps as others see them (src/look.ts, SRV-102.8): every question it answers, asked "as a follower" and "as anybody" by whom it is about, against what a real follower and somebody
// signed out get: the same. Then what it must not do: show whoever blocked them or whom they blocked, say anything of what others show their followers, act, or be free of the limits.
import { BASE, as, done, ok, sampleDrive } from '../client.mjs'
import { readFileSync } from 'node:fs'

const run = Date.now().toString(36), at = `${BASE}/cdn-cgi/local/explorer/api`, uuid = (await (await fetch(`${at}/d1/database`)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/d1/database/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message); return a.result[0].results.rows }
const h = (x) => `lok_${x}_${run}`, [me, fan, pal, foe, shut, quiet] = await Promise.all(['me', 'fan', 'pal', 'foe', 'shut', 'quiet'].map((x) => as(h(x)))), nobody = await as(), g = await sampleDrive()
const id = async (w) => (await w.ask('social/me')).id
const share = (w, k, caption, visibility = 'public', more = {}) => { const s = Math.round((g.lapTimeS + k) * 1e3) / 1e3, f = s / g.trace.t.at(-1), speed = g.trace.speed.map((v) => v / f)
  return w.ask('social/share', { track: { name: `Look ${run}` }, lapTimeS: s, trace: { ...g.trace, t: g.trace.t.map((t, i, a) => (i === a.length - 1 ? s : Math.round(t * f * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) }, vehicleClass: 'Senior', conditions: 'Dry', caption, visibility, ...more }) }
await fan.ask('social/follow', h('me')); await me.ask('social/follow', h('pal')); await me.ask('social/follow', h('fan')); await me.ask('social/rival', h('pal'))
// Ties of others among themselves, which are nobody's to notice.
await fan.ask('social/follow', h('pal')); await pal.ask('social/follow', h('foe')); await foe.ask('social/block', h('shut')); await quiet.ask('social/mute', h('pal'))
const laps = { open: await share(me, 3, 'open lap'), fans: await share(me, 1, 'fans lap', 'followers'), own: await share(me, 0, 'own lap', 'private'), hid: await share(me, 2, 'hid lap'), pal: await share(pal, 4, 'pal open'), palFans: await share(pal, -2, 'pal fans', 'followers'), foe: await share(foe, -1, `foe lap ${run}`), mine2: await share(me, 5, 'second open') }
await db(`UPDATE laps SET hidden_at = ${Date.now()} WHERE id = '${laps.hid.id}'`)
for (const w of [fan, pal, foe, shut, quiet]) { await w.ask('social/comment', laps.open.id, `said by ${await w.ask('social/me').then((u) => u.handle)}`, 10); await w.ask('social/like', laps.open.id) }
await fan.ask('social/comment', laps.fans.id, 'among fans', 20); await fan.raw('community/places/reactAt', laps.open.id, 20, 'fire')
await me.ask('community/analyses/postAnalysis', { a: laps.open.id, b: laps.pal.id, title: 'open pair', text: '', notes: [], visibility: 'public' }); await me.ask('community/analyses/postAnalysis', { a: laps.fans.id, b: laps.pal.id, title: 'fans pair', text: '', notes: [], visibility: 'followers' })
await me.ask('community/collections/putCollection', { title: 'Open shelf', about: '', visibility: 'public' }); await me.ask('community/collections/putCollection', { title: 'Own shelf', about: '', visibility: 'private' })
for (const k of ['open', 'fans', 'own']) await me.raw('community/stories/addStory', { attach: { kind: 'lap', postId: laps[k].id }, words: `${k} tale` })
const club = await me.ask('social/makeClub', { name: `Look club ${run}`, about: 'open words', homeTrackId: laps.open.track.id }); for (const w of [pal, fan]) await w.ask('social/joinClub', club.id); const inClub = { clubId: club.id }
await me.ask('more/clubs/pinNote', club.id, { track: laps.open.track.id, vehicleClass: 'Senior', corner: 1, text: 'open note' })
/** Asked as another by `w`: the answer, whole. */
const looks = async (w, who, path, ...args) => (await w.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-As': who }, body: JSON.stringify(Object.fromEntries(args.flatMap((v, i) => (v === undefined ? [] : [[i, v]])))) })).json()
const src = readFileSync(new URL('../../src/look.ts', import.meta.url), 'utf8'), shown = [...src.slice(src.indexOf('new Set('), src.indexOf('])')).matchAll(/'([\w/]+)'/g)].map((m) => m[1])
const user = h('me'), all = Object.values(laps).map((l) => l.id), every = (path) => all.map((x) => [path, x]), track = laps.open.track.id
const ASKS = [
  ['social/club', club.id], ['social/challenges', club.id], ['social/feed', null, inClub], ['social/leaderboard', track, { vehicleClass: 'Senior', ...inClub }], ['more/clubs/top', club.id], ['more/clubs/people', club.id], ['more/clubs/ids', club.id], ['more/clubs/days', club.id], ['more/clubs/notes', club.id], ['more/clubs/corner', club.id, 1], ['more/clubs/cover', club.id], ['more/boards/board', track, { vehicleClass: 'Senior', ...inClub }], ['more/boards/board', track, { vehicleClass: 'Senior' }], ['more/boards/art', [track]], ['more/circle/lapsOf', all],
  ['social/me'], ['social/user', user], ['social/userFront', user], ['social/userLaps', user], ['social/userLaps', user, null, 30, { trackId: track }], ['social/progress', user], ['social/progress', user, track], ['social/versus', user, h('pal')], ['social/unread'],
  ['social/activity'], ['community/days/dayNear', { track }], ['community/days/dayNear', { lap: laps.open.id }], ['social/track', track], ['social/recordBook', track], ['social/myLaps', track, { limit: 1 }], ['social/challengesOf', track], ['community/messages/unreadThreads'], ['more/requests/fresh'], ['more/kept/since', null], ['more/boards/near', track, { vehicleClass: 'Senior' }, { first: 1, timeS: laps.open.lapTimeS, userId: laps.open.author.id }],
  ['more/account/state'], ['more/circle/reader'], ['more/circle/known'], ['more/circle/badges', user], ['more/circle/outline', track], ['more/circle/telemetries', all], ['more/circle/bests', [track]], ['more/circle/ownBests', [track]], ['more/circle/lapsAt', { track }],
  ['community/analyses/analyses', { handle: user }], ['community/analyses/analyses', { by: user }], ['community/analyses/analyses', { postId: laps.open.id }], ['community/analyses/analyses'], ['community/collections/collections', user], ['community/stories/rings'], ['community/stories/highlights', user], ['community/beside/beside', user], ['community/beside/beside'],
  ...['social/post', 'social/telemetry', 'social/comments', 'social/lesson', 'social/standing', 'social/lapClocks', 'social/learnFrom', 'community/places/placeReactions', 'community/places/commentsAt', 'community/places/threadAt', 'community/places/gistAt', 'community/reviews/helped'].flatMap(every), ['social/lapClocks', all], ['community/analyses/answersTo', 'none'],
]
ok('each question it answers is asked here', shown.every((p) => ASKS.some(([q]) => q === p)), shown.filter((p) => !ASKS.some(([q]) => q === p)).join())
const plain = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)).filter(([n]) => !/^(at|v|now|from)$/.test(n))) : x))
/** What is of a reader's own: their name, their settings, what they wrote and pressed. A real one has some; the one who is not there has none. */
const own = (path, s) => (path === 'social/me' || /^more\/(account|circle\/(reader|known))/.test(path) ? /^\{"error/.test(s) ? s : '' : s.replace(/"(likedByMe|mine)":true/g, '"$1":false'))
const same = async (who, real) => { const odd = []; let held = 0
  for (const [p, ...a] of ASKS) { let x, y, alike = false
    // Others write meanwhile, so a list of everybody's may move between the two that ask: one that is really another stays so.
    for (let n = 0; n < 6 && !alike; n++) { [x, y] = await Promise.all([looks(me, who, p, ...a), real.raw(p, ...a)]); alike = own(p, plain(x)) === own(p, plain(y)) }
    if (!y.error && y.value !== null) held++; if (!alike) odd.push(`${p} ${plain(a).slice(0, 60)}\n         as ${who}: ${plain(x).slice(0, 300)}\n         really: ${plain(y).slice(0, 300)}`) }
  if (odd.length) console.log(`     ${odd.join('\n     ')}`)
  console.log(`     ${ASKS.length} questions, ${held} with an answer`)
  return !odd.length }
ok('as anybody: what somebody signed out gets, to the letter', await same('anybody', nobody))
// The fan has pressed "like" and said things; held against it is a follower who did nothing.
const still = await as(h('still')); await still.ask('social/follow', h('me')); const stillId = await id(still)
ok('as a follower: what a real one gets', await (async () => { const real = { raw: async (...a) => JSON.parse(JSON.stringify(await still.raw(...a)).replaceAll(stillId, 'as-follower').replaceAll(h('still'), '-')) }; return same('follower', real) })())
const text = async (who) => (await Promise.all(ASKS.map(([p, ...a]) => looks(me, who, p, ...a)))).map((x) => JSON.stringify(x)).join('\n')
const [f, n] = [await text('follower'), await text('anybody')]
ok('the lap for followers is there as a follower, and not as anybody', f.includes('fans lap') && f.includes('fans pair') && !n.includes('fans lap') && !n.includes('fans pair') && f.includes('open lap') && n.includes('open lap'))
ok('one\'s own alone, and one staff has hidden, in neither', !/own lap|hid lap|Own shelf|own tale/.test(f + n))
ok('nor what somebody else shows their followers, though the one who looks follows them', !(f + n).includes('pal fans') && JSON.stringify(await me.ask('social/post', laps.palFans.id)).includes('pal fans'))

// ---- nobody whom they do not see
await me.ask('social/block', h('shut')); await foe.ask('social/block', h('me')); await me.ask('social/mute', h('quiet'))
const [f2, n2] = [await text('follower'), await text('anybody')]
ok('whom they blocked, and who blocked them, is in neither look', [h('shut'), h('foe'), `foe lap ${run}`].every((x) => !(f2 + n2).includes(x)) && (f + n).includes(h('shut')) && (f + n).includes(h('foe')))
ok('nor by asking for them', (await Promise.all(['follower', 'anybody'].flatMap((w) => [looks(me, w, 'social/user', h('foe')), looks(me, w, 'social/post', laps.foe.id)]))).every((x) => x.error?.code === 'not-found' || x.value === null))
const said = await Promise.all(['follower', 'anybody'].map(async (w) => (await looks(me, w, 'social/post', laps.open.id)).value.commentCount))
ok('nor is what those two said counted at a lap, signed in or out (SRV-99)', said.every((x) => x === 3), said.join())
ok('whom they only muted others still read', f2.includes(h('quiet')) && n2.includes(h('quiet')))

// ---- it costs what it is about, and not what there is: each tie is looked up, and not all there are gone through
// Asked with the people there are, and with a thousand strangers more who follow, mute and block one another and one of those the laps are about. (Who is shut out is read whole for a driver's page, by a real one too: most.mjs holds that.) It was an end in rows, twice a real one's and a hundred, and red by one
// (SRV-99): how many a question reads goes by whether the record book of that track was worked out yet, by whoever asked or the clean-up of another try here, and by how many held the record there. The least of three is taken, for that may come between.
const rowsOf = async (w, as_, path, ...args) => { const r = await w.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(as_ ? { 'X-As': as_ } : {}) }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) }); return JSON.parse(r.headers.get('x-cost') ?? '[]').reduce((k, c) => k + c[0], 0) }
const COSTLY = [['social/user', user], ['social/post', laps.open.id], ['social/userFront', user], ['social/comments', laps.open.id], ['social/leaderboard', track], ['more/circle/known']]
const read = async () => { const all = []; for (const as_ of ['follower', 'anybody']) for (const [p, ...a] of COSTLY) { const n = []; for (let k = 0; k < 3; k++) n.push(await rowsOf(me, as_, p, ...a)); all.push([`${p} as ${as_}`, Math.min(...n)]) } return all }
await me.ask('social/recordBook', track)
const few = await read(), many = 1000, theirs = `lok-many-${run}`, some = (kind, by, to, which = '1') => `INSERT INTO ties (kind, by_id, to_id, at) SELECT '${kind}', ${by}, ${to}, 1 FROM users u WHERE u.id LIKE '${theirs}-%' AND ${which}`
await db(`INSERT INTO users (id, handle, name, avatar_seed, created_at) WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM s WHERE i < ${many}) SELECT '${theirs}-' || i, 'lokm' || i || '_${run}', 'Many', 1, 1 FROM s`)
const palId = await id(pal), next = `(SELECT v.id FROM users v WHERE v.id > u.id AND v.id LIKE '${theirs}-%' ORDER BY v.id LIMIT 1)`
for (const kind of ['follow', 'mute', 'block']) { await db(some(kind, 'u.id', `'${palId}'`)); await db(some(kind, 'u.id', next, `${next} IS NOT NULL`)) }
const more = await read(), grew = more.filter(([, n], i) => !(few[i][1] > 0) || n > few[i][1] + 15)
await db(`DELETE FROM users WHERE id LIKE '${theirs}-%'`)
ok(`with ${many} people more and ${6 * many - 3} ties it reads the same`, !grew.length, grew.join('; ')); console.log(`     ${few.map(([p, n], i) => `${p} ${n}, ${more[i][1]}`).join('; ')}`)

// ---- it does nothing
const out = {}; new Function('out', readFileSync(new URL('../../src/methods.ts', import.meta.url), 'utf8').replace(/ as const/g, '').replace(/export const (\w+)/g, 'out.$1'))(out)
const paths = [...Object.keys(out.SOCIAL).map((m) => `social/${m}`), ...[['community', out.COMMUNITY], ['more', out.MORE]].flatMap(([k, t]) => Object.entries(t).flatMap(([a, m]) => Object.keys(m).map((x) => `${k}/${a}/${x}`)))], kind = (p) => { const [k, a, b] = p.split('/'); return k === 'social' ? out.SOCIAL[a] : (k === 'more' ? out.MORE : out.COMMUNITY)[a][b] }
ok('nothing that writes is answered', shown.every((p) => kind(p) === 'reads'))
const rest = paths.filter((p) => !shown.includes(p)), loose = []
for (const w of ['follower', 'anybody']) for (const p of rest) { const a = await looks(me, w, p, laps.open.id, true); if (a.error?.code !== 'forbidden') loose.push(`${w} ${p} ${JSON.stringify(a).slice(0, 80)}`) }
ok(`each of the ${rest.length} others is refused`, !loose.length, loose.join('\n'))
ok('nor is another word taken for one', (await looks(me, 'staff', 'social/me')).error?.code === 'forbidden' && (await looks(me, '', 'social/me')).error?.code === 'forbidden')
ok('nobody signed out looks as anybody', (await looks(nobody, 'follower', 'social/user', user)).error?.code === 'signed-out')
ok('a file is not sent as another, nor told to them', (await (await me.go('/api/blob', { method: 'PUT', headers: { 'X-As': 'follower' }, body: new Uint8Array(9) })).json()).error?.code === 'forbidden')
const left = await db(`SELECT (SELECT COUNT(*) FROM users WHERE id = 'as-follower') + (SELECT COUNT(*) FROM ties WHERE 'as-follower' IN (by_id, to_id)) + (SELECT COUNT(*) FROM limits WHERE instr(key, 'as-follower')) + (SELECT COUNT(*) FROM kept WHERE user_id = 'as-follower')`)
ok('nothing in the store is of the one who is not there', left[0][0] === 0, left)
const cost = async () => Number((await db(`SELECT COALESCE(SUM(n), 0) FROM limits WHERE key LIKE 'ask|${await id(me)}|%'`))[0][0]), was = await cost()
await Promise.all(Array.from({ length: 30 }, () => looks(me, 'follower', 'social/user', user)))
ok('it counts as any question of theirs', (await cost()) > was || new Date().getSeconds() < 5, [was, await cost()])
done()
