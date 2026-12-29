// The drivers somebody looks after (SRV-97.9): their own list, of which nobody else learns, and on it only what its owner may see anyway.
import { BASE, as, done, ok, sampleDrive } from '../client.mjs'
const run = Date.now().toString(36), D = (m) => `community/drivers/${m}`, h = (n) => `mine_${n}${run}`, [coach, ana, leo, mia, eve] = await Promise.all(['coach', 'ana', 'leo', 'mia', 'eve'].map((n) => as(h(n)))), nobody = await as()
const drive = await sampleDrive(), at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message) }
let track, nth = 0
const T0 = Math.floor(Date.now() / 9e5) * 9e5
const lap = async (p, f, visibility = 'public', ago = 0) => {
  const trace = structuredClone(drive.trace); delete trace.openMs; delete trace.drift
  trace.t = trace.t.map((x) => Math.round(x * f * 1000) / 1000); trace.speed = trace.speed.map((v) => v / f); trace.minSpeed = Math.min(...trace.speed); trace.maxSpeed = Math.max(...trace.speed)
  const x = await p.ask('social/share', { key: `mine-${run}-${Math.round(f * 1e4)}-${visibility}`, track: track ? { id: track } : { name: `Mine ${run}` }, lapTimeS: trace.t.at(-1), trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility }); track = x.track.id
  // Whole days ago, all from one moment: of two shared a second apart the quarter of an hour may end between them.
  if (ago) await db(`UPDATE laps SET created_at = ${T0 + ++nth - ago * 864e5} WHERE id = '${x.id}'`)
  return x
}
const list = async (who = coach) => who.ask(D('myDrivers')), one = async (n, who) => (await list(who)).find((d) => d.user.handle === h(n)), best = async (n, who) => (await one(n, who))?.bests[0], days = async (n) => (await best(n))?.laps.map((l) => l.id).join()
const old = await lap(ana, 1.3, 'public', 9), now = await lap(ana, 1.25, 'public', 2), first = await lap(leo, 1.4, 'public', 3), shy = await lap(leo, 1.2, 'followers', 3), own = await lap(leo, 1.1, 'private', 3), stays = await lap(mia, 1.35, 'public', 20)
// What each of them, somebody else and nobody can read of them and of the coach, before there is a list.
const seen = async () => JSON.stringify(await Promise.all([ana, leo, eve, nobody].flatMap((w) => [w.raw('social/user', h('coach')), w.raw('social/user', h('ana')), w.raw('social/unread'), w.raw('social/activity'), w.raw('community/beside/beside'), w.raw(D('myDrivers')), w.raw(D('myPeople')), w.raw('community/messages/threads'), w.raw('social/rivals'), w.raw('social/hidden')])))
const was = await seen()
await Promise.all(['ana', 'leo', 'mia'].flatMap((n) => [1, 2].map(() => coach.ask(D('keepDriver'), h(n)))))
ok('put on at once twice, they stand there once', (await list()).map((d) => d.user.handle).sort().join() === ['ana', 'leo', 'mia'].map(h).sort().join())
ok('nobody hears or sees of it, those on it neither', (await seen()) === was)
const slow = await lap(ana, 1.27, 'public', 2)
ok('of each day the quickest, the oldest first, and no slower one of the same', await days('ana') === [old.id, now.id].join() && await days('mia') === stays.id && await days('leo') === first.id && !JSON.stringify(await list()).includes(slow.id))
{ // Late in the evening and after midnight are two days somewhere: of six hours each, one was lost.
  const x = await lap(mia, 1.36), y = await lap(mia, 1.37), T = Date.UTC(2026, 0, 5, 21, 40); await db(`UPDATE laps SET created_at = ${T} WHERE id = '${x.id}'`); await db(`UPDATE laps SET created_at = ${T + 40 * 6e4} WHERE id = '${y.id}'`)
  ok('two laps forty minutes apart are both there: midnight may be between them', await days('mia') === [x.id, y.id, stays.id].join()) }
{ // What the coach told them (SRV-97.14): with the list, by the rules of the lap it is about.
  const R = (m) => `community/reviews/${m}`, review = async (p, l, n, first) => { const q = await p.ask(R('askReview'), { postId: l.id, ask: 'And this one?', corners: [], to: { handles: [h('coach')] }, key: `mine-q-${run}-${n}` }); return (await coach.ask(R('sendReview'), q.id, { key: `mine-a-${run}-${n}`, notes: [{ atM: 40, kind: 'try', text: 'Later.' }], first, summary: '' })).id }, when = (id, ago) => db(`UPDATE reviews SET at = ${T0 - ago * 864e5} WHERE id = '${id}'`), told = async (n) => (await one(n)).told ?? []
  ok('told nothing, there is nothing', !(await list()).some((d) => d.told || d.reviewed))
  const a = await review(ana, old, 1, 2), b = await review(leo, first, 2, 1); await when(a, 5)
  ok('what was told, and the lap that came of it', JSON.stringify((await told('ana')).map((t) => [t.id, t.first, t.lap, t.since])) === JSON.stringify([[a, 2, old.id, now.id]]) && (await told('leo'))[0].since === undefined && !(await one('mia')).reviewed, JSON.stringify(await told('ana')))
  ok('since when, and the weather of that lap', (await told('ana'))[0].from === (await told('ana'))[0].at && (await told('ana'))[0].weather === 'Dry')
  { const again = await review(ana, now, 93, 2), t = await told('ana'); ok('of a corner that was named twice there is one line, against the lap of the first time', t.length === 1 && t[0].id === again && t[0].lap === old.id && t[0].since === now.id && t[0].from < t[0].at, JSON.stringify(t)); await coach.ask('more/undo/removeReview', again) }
  await db(`UPDATE laps SET drove_on = '2020-01-01' WHERE id IN ('${now.id}', '${slow.id}')`)
  ok('a lap shared since and driven before is none that came of it, and its day is not told', (await told('ana'))[0].since === undefined && !JSON.stringify(await list()).includes('2020-01-01'))
  await db(`UPDATE laps SET drove_on = NULL, conditions = 'Wet' WHERE id IN ('${now.id}', '${slow.id}')`)
  ok('one in the rain is said to be that', (await told('ana'))[0].since === undefined && (await told('ana'))[0].other === 'Wet')
  await db(`UPDATE laps SET conditions = 'Dry' WHERE id IN ('${now.id}', '${slow.id}')`)
  await db(`UPDATE laps SET visibility = 'private' WHERE id IN ('${now.id}', '${slow.id}')`)
  ok('nor one the coach may not see', (await told('ana'))[0].since === undefined && !JSON.stringify(await list()).includes(now.id))
  await db(`UPDATE laps SET visibility = 'public' WHERE id IN ('${now.id}', '${slow.id}')`)
  await db(`UPDATE laps SET visibility = 'private' WHERE id = '${first.id}'`)
  ok('of a lap that is out of sight only that there was a review', !(await one('leo')).told && (await one('leo')).reviewed === true && !JSON.stringify(await list()).includes(b))
  await db(`UPDATE laps SET visibility = 'public' WHERE id = '${first.id}'`)
  { // SRV-97.33: what was said, where it was one thing; when one spoke last, also of a lap that is out of sight; and who takes none.
    const place = `${track} Senior`, x = (await one('ana')).told[0]; ok('what was said is there, and when last', x.words === 'Later.' && (await one('ana')).spoke[place] === x.at, JSON.stringify(await one('ana')))
    await db(`UPDATE reviews SET notes = '[{"atM":40,"kind":"try","text":"Later.","id":"a"},{"atM":90,"kind":"question","text":"Why?","id":"b"}]' WHERE id = '${x.id}'`); ok('of two notes it is not said which is of that corner', (await one('ana')).told[0].words === '')
    await db(`UPDATE laps SET visibility = 'private' WHERE id = '${first.id}'`); ok('of a lap out of sight one knows when one spoke, and nothing of the lap', (await one('leo')).spoke[place] > 0 && !JSON.stringify(await one('leo')).includes(first.id)); await db(`UPDATE laps SET visibility = 'public' WHERE id = '${first.id}'`)
    await leo.ask('social/setPrivacy', { comments: 'followers' }); const shut = (await one('leo')).closed === true && !(await one('ana')).closed; await coach.ask('social/follow', h('leo')); const lets = !(await one('leo')).closed; await coach.ask('social/follow', h('leo'), false); await leo.ask('social/setPrivacy', { comments: 'everyone' })
    ok('who takes no reviews from the reader is said to, by the rule of their laps', shut && lets && !(await one('leo')).closed) }
  const c = [await review(ana, old, 3, 3), await review(ana, old, 4, 1)]
  ok('two of a place, the last ones', (await told('ana')).map((t) => t.id).sort().join() === [...c].sort().join())
  await eve.ask(D('keepDriver'), h('ana')); ok('and another who looks after them is told nothing of it', !(await one('ana', eve)).told && !(await one('ana', eve)).reviewed && !(await one('ana', eve)).spoke); await eve.ask(D('keepDriver'), h('ana'), false)
}
await coach.ask('social/follow', h('leo'))
ok('a lap for followers once one follows, and a private one never', await days('leo') === shy.id && !JSON.stringify(await list()).includes(own.id))
await coach.ask('social/follow', h('leo'), false)
ok('and no more once one does not', await days('leo') === first.id)
ok('oneself, nobody, no yes or no, signed out', await coach.fails('invalid', D('keepDriver'), h('coach')) && await coach.fails('not-found', D('keepDriver'), h('nope')) && await coach.fails('invalid', D('keepDriver'), h('ana'), 'x') && await nobody.fails('signed-out', D('keepDriver'), h('ana')) && !(await list(nobody)).length)
const out = await coach.ask('more/account/takeOut'), theirs = await ana.ask('more/account/takeOut')
ok('it is in what its owner takes along, and in nobody else’s', out.ties.filter((t) => t.kind === 'mine').length === 3 && !JSON.stringify(theirs).includes('"mine"'))
// Whoever blocks is off the list, and cannot be told from somebody who is not there.
await ana.ask('social/block', h('coach'))
ok('who blocks the coach is gone from it, and not to be put on again', !(await one('ana')) && await coach.fails('not-found', D('keepDriver'), h('ana')))
await ana.ask('social/block', h('coach'), false)
ok('unblocked, nothing comes back by itself', !(await one('ana')))
await coach.ask('social/block', h('leo'))
ok('whom the coach blocks as well', !(await one('leo')) && (await coach.raw(D('keepDriver'), h('leo'))).error)
ok('and is told so in words', /unblock/.test((await coach.raw(D('keepDriver'), h('leo'))).error.message))
ok('and the others stay: one block emptied the whole list', !!(await one('mia')) && (await coach.ask(D('myPeople'))).map((u) => u.handle).join() === h('mia'))
await coach.ask('social/block', h('leo'), false)
await coach.ask(D('keepDriver'), h('mia'), false)
ok('taken off', !(await list()).length)
await coach.ask(D('keepDriver'), h('mia')); await mia.ask('more/account/close', h('mia'), true)
ok('who closed their account is on no list', !(await list()).length)
{ const most = 30, many = await Promise.all(Array.from({ length: most + 1 }, (_, i) => as(h(`n${i}`)))), did = []; for (let i = 0; i < many.length; i += 8) did.push(...await Promise.all(many.slice(i, i + 8).map((_, k) => coach.raw(D('keepDriver'), h(`n${i + k}`)))))
  ok('thirty and no more', (await list()).length === most && did.filter((r) => r.error?.code === 'invalid').length === 1) }
done()
