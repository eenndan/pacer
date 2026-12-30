// By whose clock a day is over (SRV-99.39, src/clock.ts): asked at 23:30 and at 00:30 of the world's clock by readers in Los Angeles, Berlin and Auckland. In Los Angeles it is the afternoon of a day whose evening is still to
// come, in Berlin the hour after it, in Auckland the next day's noon. The server is told the time with the question, which it takes on a developer's machine alone.
import { BASE, as, done, monthOld, ok, sampleDrive } from '../client.mjs'
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(JSON.stringify(a)); return a.result.at(-1).results.rows }
const same = (what, a, b) => { const is = JSON.stringify(a) === JSON.stringify(b); ok(what, is); if (!is) console.log('     is ', JSON.stringify(a), '\n     not', JSON.stringify(b)) }
const DAY = 864e5, run = Date.now().toString(36).slice(-6), K = 'more/clubs/', D0 = (Math.floor(Date.now() / DAY) + 2) * DAY, day = (n) => new Date(D0 + n * DAY).toISOString().slice(0, 10)
/** The day it is about, `day(0)`: half an hour before its end by the world's clock, and half an hour after. */
const LATE = D0 + DAY - 18e5, EARLY = D0 + DAY + 18e5, ZONES = { 'Los Angeles': -480, Berlin: 60, Auckland: 780 }
/** Asked at that time, from there; what was answered, or why not. */
const from = async (p, zone, now, path, ...args) => { const a = await (await p.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Now': String(now), ...(zone === null ? {} : { 'X-Zone': String(zone) }) }, body: JSON.stringify(Object.fromEntries(args.flatMap((v, i) => (v === undefined ? [] : [[i, v]])))) })).json(); return a.error ? { no: a.error.message } : { is: a.value } }
const people = (n, x) => Promise.all(Array.from({ length: n }, (_, i) => as(`zone_${x}${i}_${run}`)))
const [boss, ann] = await people(2, 'a'), track = (await boss.ask('social/tracks'))[0].id
const made = async (name, ...days) => { const club = (await boss.ask('social/makeClub', { name: `${name} ${run}`, homeTrackId: track })).id, posts = []; await db(`DELETE FROM limits WHERE key LIKE 'club%'`); for (const d of days) posts.push((await boss.ask(`${K}tell`, club, { text: name, ...d })).id); return { club, posts } }

// ---- an evening, asked about long before
const eve = await made('Evening', { on: day(0), at: '19:00' }, { on: day(3) }), whole = await made('Whole', { on: day(0) }, { on: day(3) })
await ann.ask('social/joinClub', eve.club); await ann.ask('social/joinClub', whole.club)
const each = async (all, f) => { const out = []; for (const x of all) out.push(await f(x)); return out }, again = async (zone, now) => { await db(`UPDATE club_posts SET asked_again_at = NULL WHERE id = '${whole.posts[0]}'`); return (await from(boss, zone, now, `${K}remind`, whole.posts[0])).no ?? 'reminded' }
const given = await sampleDrive(), lapAt = (name) => ({ track: { name }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: 'x', visibility: 'public' }), no = 'There is no answer to wait for.'
for (const [when, now] of [['23:30', LATE], ['00:30', EARLY]]) for (const [name, k] of [['at seven', eve], ['without a time', whole]]) {
  const got = {}; for (const [place, zone] of Object.entries(ZONES)) { await db(`UPDATE club_posts SET asked_again_at = NULL WHERE id = '${k.posts[0]}'`); got[place] = (await from(boss, zone, now, `${K}remind`, k.posts[0])).no ?? 'reminded' }
  same(`${when}, a day ${name}: they can be reminded where it is still to come, and nowhere else`, got, { 'Los Angeles': 'reminded', Berlin: no, Auckland: no })
}
same('and say that they come, as they could before', (await from(ann, -480, EARLY, `${K}answer`, eve.posts[0], { yes: true })).is?.day.yes, 1)
same('who does not say where they are: it is not over while it is on anywhere', await each([EARLY, D0 + 1.5 * DAY - 6e4, D0 + 1.5 * DAY + 6e4], (now) => again(null, now)), ['reminded', 'reminded', no])

// ---- who joins then
for (const [when, now] of [['23:30', LATE], ['00:30', EARLY]]) {
  const got = {}, news = await people(3, when === '23:30' ? 'l' : 'e')
  for (const [i, [place, zone]] of Object.entries(ZONES).entries()) { await from(news[i], zone, now, 'social/joinClub', eve.club); const { is } = await from(news[i], zone, now, 'social/activity'); got[place] = is.items.filter((x) => x.kind === 'club').map((x) => x.on).join() }
  same(`${when}: whoever joins is told of the next day, by their clock`, got, { 'Los Angeles': day(0), Berlin: day(3), Auckland: day(3) })
}

// ---- further up on the club's page: days to come, of which three are shown
const many = await made('Many', { on: day(0), at: '08:00' }, { on: day(0), at: '09:00' }, { on: day(0), at: '10:00' }, { on: day(2) }); await db(`DELETE FROM limits WHERE key LIKE 'club%'`)
for (let i = 0; i < 6; i++) { await boss.ask(`${K}tell`, many.club, { text: `Word ${i}` }); await db(`DELETE FROM limits WHERE key LIKE 'club%'`) }
same('three days that are over do not stand in the way of the one to come', (await from(boss, 60, EARLY, `${K}posts`, many.club)).is.ahead?.map((p) => p.day.on), [day(2)])

// ---- an account that is closed
for (const [i, now] of [LATE, EARLY].entries()) {
  const [kim] = await people(1, `k${i}`), me = await kim.ask('social/me'); await db(`UPDATE sessions SET made_at = ${now} WHERE user_id = '${me.id}'`)
  const { is: ends } = await from(kim, -480, now, 'more/account/close', me.handle)
  // The day that is named is the last that is over everywhere by then: 13 hours before is within it (web/online/leave.tsx).
  const named = new Date(ends - 13 * 36e5).toISOString().slice(0, 10), over = Date.parse(`${named}T00:00:00Z`) + DAY + 12 * 36e5
  same(`${i ? '00:30' : '23:30'}: a closed account is there until its last day is over in Los Angeles too, and has its fourteen`, [ends >= over, ends - now >= 14 * DAY, ends - now < 15.5 * DAY], [true, true, true])
}

// ---- three clubs whose day at a track is over do not hide the one that is still to come there
{
  const there = (await boss.ask('social/share', await lapAt(`Three ${run}`))).track.id, four = []
  for (const [i, on] of [day(0), day(0), day(0), day(2)].entries()) { const k = (await boss.ask('social/makeClub', { name: `Three ${i} ${run}`, ...(i < 3 ? { homeTrackId: there } : {}) })).id; await db(`DELETE FROM limits WHERE key LIKE 'club%'`); await boss.ask(`${K}tell`, k, { text: 'x', on, ...(i < 3 ? {} : { trackId: there }) }); four.push(k) }
  same('three clubs whose day is over do not hide the one that is still to come there', (await from(boss, 60, EARLY, `${K}at`, there)).is.clubs.filter((k) => k.days).map((k) => [k.club.id, k.days.map((d) => d.on)]), [[four[3], [day(2)]]])
}

// ---- what was driven since something was said: by the driver's own clock for them, and for whoever said it, elsewhere, half a day less
{
  const [drv, coach] = await people(2, 'd'); await monthOld(drv, coach)
  /** Told something at `said`; and whether a lap driven on `on`, shared an hour after, came of it: for the driver, and for the coach in Berlin. */
  const after = async (n, said, zone, on) => {
    const lap = { ...lapAt(`Since ${n} ${run}`) }, old = await drv.ask('social/share', lap), q = await drv.ask('community/reviews/askReview', { postId: old.id, ask: 'What now?', to: { handles: [(await coach.ask('social/me')).handle] } })
    await coach.ask('community/reviews/sendReview', q.id, { notes: [{ atM: 50, kind: 'try', text: 'Later' }], first: 1, summary: 'Brake later' }); await db(`UPDATE reviews SET at = ${said} WHERE ask_id = '${q.id}'`)
    const l = await drv.ask('social/share', lap); await db(`UPDATE laps SET created_at = ${said + 36e5}, drove_on = '${on}' WHERE id = '${l.id}'`)
    return each([[drv, zone], [coach, 60]], async ([p, z]) => (await from(p, z, said + 72e5, 'community/reviews/reviewRequest', q.id)).is?.after?.id === l.id)
  }
  // Said at 16:30 there, which is 01:30 of the next day in Berlin.
  same('driven that evening in Los Angeles: the driver and the coach in Berlin are both told of it', await after(1, D0 + DAY + 18e5, -480, day(0)), [true, true])
  // Said at ten in the morning in Berlin: half a day less is the day before.
  same('driven in Berlin the day before a morning it was said: the driver is not told that it came of that', (await after(2, D0 + DAY + 9 * 36e5, 60, day(0)))[0], false)
}

// ---- a film that is put away: the day is the reader's, as on the lap's page
{
  const [fil] = await people(1, 'f'), lap = await fil.ask('social/share', lapAt(`Film ${run}`)), id = (await fil.ask('social/me')).id
  await db(`INSERT INTO news (user_id, kind, who_id, at, key, data) VALUES ('${id}', 'notice', '${id}', ${LATE - 36e5}, 'film:${lap.id}', '${JSON.stringify({ film: 'small', lap: lap.id, days: 60, at: LATE })}')`)
  const got = {}, on = (n) => new Date(D0 + n * DAY).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }); for (const [place, zone] of Object.entries(ZONES)) got[place] = /From (\d+ \w+) only/.exec((await from(fil, zone, LATE, 'social/activity')).is.items[0]?.text ?? '')?.[1]
  same('a film that is put away: from the day it is there', got, { 'Los Angeles': on(0), Berlin: on(1), Auckland: on(1) })
}

// ---- a regular: on more days than anybody
{
  const [reg] = await people(1, 'r'), draft = (n) => ({ ...lapAt(`Zone ${run}`), caption: `${n}` })
  const a = await reg.ask('social/share', draft(0)), b = await reg.ask('social/share', draft(1)), mid = Math.floor(Date.now() / DAY) * DAY
  await db(`UPDATE laps SET created_at = ${mid - 18e5} WHERE id = '${a.id}'`); await db(`UPDATE laps SET created_at = ${mid + 18e5} WHERE id = '${b.id}'`)
  const got = {}; for (const [place, zone] of Object.entries({ ...ZONES, London: 0 })) got[place] = (await from(reg, zone, Date.now(), 'more/circle/badges', `zone_r0_${run}`)).is.regularAt.length
  same('an afternoon with the world\'s midnight in it is one day where it was driven', got, { 'Los Angeles': 0, Berlin: 0, Auckland: 0, London: 1 })
}

// ---- what is no place
{
  same('a clock that is none is as if nobody had said', await each(['-9999', 'x', '900', '1e2', ''], (z) => again(z, EARLY)), Array(5).fill('reminded'))
}
done()
