// What somebody was told of, or finds in a list, after the lap behind it was closed to them (SRV-102). Nine drivers one follows go past one's best; then each is out of reach another way. Whatever tells of a lap
// (news, their number, feeds, boards, what one is to beat, figures) is held against whether that reader can open it: nothing by name, and nothing by a number either.
import { BASE, as, cron, done, ok, monthOld, sampleDrive, unbroken } from '../client.mjs'
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(JSON.stringify(a.errors)); return a.result[0].results.rows }
const run = Date.now().toString(36).slice(-6), h = (x) => `aft_${x}_${run}`, KINDS = ['open', 'fans', 'left', 'own', 'gone', 'hid', 'shut', 'barred', 'bars', 'mute', 'closed'], given = await sampleDrive(), T = given.lapTimeS
const same = (what, a, b) => { const is = JSON.stringify(a) === JSON.stringify(b); ok(what, is); if (!is) console.log('     is ', JSON.stringify(a), '\n     not', JSON.stringify(b)) }
const [me, boss, other] = await Promise.all(['me', 'boss', 'other'].map((x) => as(h(x)))), all = Object.fromEntries(await Promise.all(KINDS.map(async (k) => [k, await as(h(k))]))), nobody = await as()
await monthOld(me, boss, other, ...Object.values(all)); await db(`UPDATE users SET staff = 1 WHERE handle = '${h('boss')}'`)
const who_ = Object.fromEntries(await Promise.all(KINDS.map(async (k) => [k, (await all[k].ask('social/me')).id])))
const share = (who, k, more = {}) => { const s = Math.round((T + k) * 1e3) / 1e3, f = s / given.trace.t.at(-1), speed = given.trace.speed.map((v) => v / f)
  return who.ask('social/share', { track: { name: `After ${run}` }, lapTimeS: s, trace: { ...given.trace, t: given.trace.t.map((t, i, a) => (i === a.length - 1 ? s : Math.round(t * f * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) }, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public', ...more }) }
await share(other, -9)   // the record is nobody's of these
const club = (await boss.ask('social/makeClub', { name: `After ${run}`, homeTrackId: null })).id, own = await share(me, 5), laps = {}
await Promise.all([me, ...Object.values(all)].map((p) => p.ask('social/joinClub', club, true)))
for (const k of KINDS) await me.ask('social/follow', h(k))
for (const [i, k] of KINDS.entries()) laps[k] = await share(all[k], -i / 4)
const pages = async (p, path, ...a) => { const out = []; let cur = null; do { const x = await p.ask(path, cur, ...a); out.push(...x.items); cur = x.next } while (cur && out.length < 900); return out }
const news = async () => (await pages(me, 'social/activity')).filter((i) => i.kind === 'rival').map((i) => KINDS.find((k) => laps[k].id === i.by.id)).sort()
same('all of them went past, and each is told', await news(), [...KINDS].sort())
for (const k of KINDS) await me.raw('social/rival', h(k))
// ---- and now out of reach
await all.fans.ask('social/setVisibility', laps.fans.id, 'followers')
await all.left.ask('social/setVisibility', laps.left.id, 'followers'); await me.ask('social/follow', h('left'), false)
await all.own.ask('social/setVisibility', laps.own.id, 'private')
await all.gone.ask('social/remove', laps.gone.id)
await boss.ask('more/staff/hide', 'lap', laps.hid.id, true, 'Not here')
await boss.ask('more/staff/ban', h('shut'), true, 'Not here')
await me.ask('social/block', h('barred')); await all.bars.ask('social/block', h('me'))
await me.ask('social/mute', h('mute'))
await all.closed.ask('more/account/close', h('closed'), true)
/** Whether each can be opened: that is what all else is held against. */
const opens = async (p) => new Set((await Promise.all(KINDS.map(async (k) => ((await p.raw('social/post', laps[k].id)).value ? k : null)))).filter(Boolean))
const kindsIn = (v) => { const s = JSON.stringify(v ?? null); return KINDS.filter((k) => s.includes(laps[k].id)) }
for (const when of ['at once', 'after the clean-up']) {
  if (when !== 'at once') await cron()
  const can = await opens(me), out = await opens(nobody)
  same(`${when}: what can be opened`, [[...can].sort(), [...out].sort()], [['fans', 'mute', 'open'], ['bars', 'barred', 'mute', 'open'].sort()])
  const told = await news(); same(`${when}: news of none that is out of reach`, told.filter((k) => !can.has(k)), [])
  same(`${when}: and as many are counted as are told`, await me.ask('social/unread'), (await pages(me, 'social/activity')).length)
  const track = own.track.id, asks = { feed: () => pages(me, 'social/feed', {}).then((l) => l.filter((x) => x.track.id === track)) }
  for (const sort of ['newest', 'pace']) for (const [n, q] of Object.entries({ all: {}, following: { scope: 'following' }, club: { clubId: club }, track: { trackId: track }, since: { since: Date.now() - 864e5 } })) asks[`feed ${sort} ${n}`] = () => pages(me, 'social/feed', { ...q, sort })
  for (const [n, p] of Object.entries({ meet: 'more/boards/meet', close: 'more/boards/close', front: 'more/boards/front', explore: 'social/explore', pages: 'more/boards/pages', records: 'social/records', book: 'social/recordBook', gaps: 'more/boards/gaps', known: 'more/circle/known' })) asks[n] = () => me.ask(p, ...(n === 'known' ? [{ ties: '', people: '', own: '', fresh: '' }] : []))
  for (const n of ['top', 'board', 'near']) asks[n] = () => me.ask(`more/boards/${n}`, track, n === 'near' ? { clubId: club } : {}, ...(n === 'near' ? [{ first: 2 }] : []))
  for (const n of ['top', 'people', 'ids', 'faces']) asks[`club ${n}`] = () => me.ask(`more/clubs/${n}`, n === 'faces' ? [club] : club); for (const n of ['social/search', 'more/boards/found', 'more/boards/people', 'more/boards/drivers']) asks[n] = () => Promise.all(KINDS.map((k) => me.ask(n, h(k))))
  // Whom one blocked oneself, `known` says by their id.
  const leaks = [], empty = []
  for (const [n, f] of Object.entries(asks)) { const v = await f(); if (JSON.stringify(v ?? null).length < 40) empty.push(n); const has = kindsIn(v).filter((k) => !can.has(k)), who = ['shut', 'barred', 'bars', 'closed'].filter((k) => JSON.stringify(v).includes(h(k)) || (JSON.stringify(v).includes(who_[k]) && !(n === 'known' && k === 'barred'))); if (has.length || who.length) leaks.push(`${n}: ${[...has, ...who.map((k) => `@${k}`)]}`) }
  same(`${when}: ${Object.keys(asks).length} lists have none of them`, leaks, [])
  same(`${when}: and each of those lists does say something`, empty, [])
  // Figures: of each driver what the reader can count for themselves.
  const off = []
  for (const [p, name] of [[me, 'me'], [nobody, 'nobody']]) for (const k of ['open', 'fans', 'left', 'own', 'gone', 'hid', 'mute', 'other']) {
    const u = (await p.raw('social/user', h(k))).value; if (!u) { off.push(`${name} ${k}: no page`); continue }
    const its = (await p.ask('social/userLaps', h(k), null, 100)).items, book = JSON.stringify(((await p.ask('social/recordBook')) ?? []).flatMap((t) => t.classes.filter((c) => c.record?.author?.id === u.user.id || c.lap?.author?.id === u.user.id))), n = JSON.parse(book).length
    if (u.stats.laps !== its.length || u.stats.tracks !== new Set(its.map((l) => l.track.id)).size) off.push(`${name} ${k}: ${JSON.stringify(u.stats)} for ${its.length}`)
    if (k === 'other' ? u.stats.records < 1 : u.stats.records !== 0) off.push(`${name} ${k}: ${u.stats.records} records, ${n}`)
  }
  same(`${when}: no figure counts what is out of reach`, off, [])
}

// ---- told once is told: taken back and done again it rings no more
{
  const [v, d, r] = await Promise.all(['v', 'd', 'r'].map((x) => as(h(x)))), more = { track: { name: `Bell ${run}` } }; await monthOld(v, d, r); await v.ask('social/follow', h('d'))
  await share(r, -5, more); const l = await share(v, 2, more), rings = {}
  const ring = async (what, on, off) => { rings[what] = 0; for (let i = 0; i < 4; i++) { await on(i); rings[what] += await v.ask('social/unread'); await v.ask('social/seen', Date.now() + 1); await off(i); await new Promise((f) => setTimeout(f, 5)) } }
  let x
  await ring('a follow', () => d.ask('social/follow', h('v')), () => d.ask('social/follow', h('v'), false))
  await ring('a like', () => d.ask('social/like', l.id), () => d.ask('social/like', l.id, false))
  await ring('a reaction', () => d.ask('community/places/reactAt', l.id, 20, 'fire'), () => d.ask('community/places/reactAt', l.id, 20, null))
  await ring('a lap that goes past', async (i) => { x = await share(d, -i / 10, more) }, () => d.ask('social/remove', x.id))
  await ring('one that takes the record', async (i) => { x = await share(d, -6 - i / 10, more) }, () => d.ask('social/remove', x.id))
  same('taken back and done again, each rings once', rings, { 'a follow': 1, 'a like': 1, 'a reaction': 1, 'a lap that goes past': 1, 'one that takes the record': 0 })
  await d.ask('social/like', l.id); const it = (await v.ask('social/activity')).items.find((i) => i.kind === 'like')
  ok('and stands in the list all the same', it?.lap.id === l.id)
  const mine = await share(v, -1, more); await share(d, -1.5, more)
  ok('a new best of one’s own that somebody goes past is news', await v.ask('social/unread') === 1 && !!mine)
  // One that stands is dated anew where a lap before it comes or goes: that rings no more either.
  const four = { track: { name: `Bell two ${run}` } }, base = await share(v, 2, four), slow = await share(d, 4, four), unread = async () => { const n = await v.ask('social/unread'); await v.ask('social/seen', Date.now() + 1); await new Promise((f) => setTimeout(f, 5)); return n }
  await unread(); const x1 = await share(d, 1, four), first = await unread(); await d.ask('social/remove', x1.id)
  // Not looked at in between: it is dated by the new lap then, and would count.
  await share(d, 0.9, four); await d.ask('social/setVisibility', slow.id, 'private'); const closed = await unread()
  await d.ask('social/setVisibility', slow.id, 'public')
  same('nor where a slower lap of theirs is closed and opened', [first, closed, await unread(), !!base], [1, 0, 0, true])
  // What somebody did more than a day ago is another matter: a lap with a fault in its clock was taken back, and this one is true.
  await db(`UPDATE rung SET at = at - 90000000 WHERE user_id = (SELECT id FROM users WHERE handle = '${h('v')}')`)
  await d.ask('social/like', l.id, false); await db(`UPDATE rung SET at = at - 90000000 WHERE what LIKE 'like:${l.id}%'`); await d.ask('social/like', l.id)
  same('a day later it is news', await unread(), 1)
  // Open and shut: a few times; and shut whenever they like.
  await unbroken(36e5, 20)
  const shut = await share(d, 3, more), said = { public: [], private: [] }; for (let i = 0; i < 28; i++) { const to = i % 2 ? 'public' : 'private'; said[to].push((await d.once('social/setVisibility', shut.id, to)).error?.code ?? 'done') }
  const tags = []; for (let i = 0; i < 13; i++) tags.push((await d.once('social/editPost', shut.id, { vehicleClass: i % 2 ? 'Senior' : 'Junior' })).error?.code ?? 'done')
  same('nor is it put from one class into another on and on', [tags.filter((x) => x === 'done').length, tags.at(-1)], [12, 'unavailable'])
  same('one lap opened on and on is told to wait; closed it is each time', [said.public.filter((x) => x === 'done').length, said.public.at(-1), said.private.every((x) => x === 'done'), (await r.raw('social/post', shut.id)).error?.code], [12, 'unavailable', true, 'not-found'])
}
done()
