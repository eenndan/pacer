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
