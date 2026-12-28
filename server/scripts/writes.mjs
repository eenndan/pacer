// What each thing a person does costs on a full store (scripts/many.mjs), as cost.mjs has it for what they look at: rows read and written, the dearest first.
// `PACER_SERVER=http://127.0.0.1:<port> node scripts/writes.mjs [--why <part of a name>] [--as <handle>] [--plans]`. Each is undone where it can be. `--close` then closes that account.
import { as } from './client.mjs'
import { plans } from './plans.mjs'

if (!process.env.PACER_SERVER) { console.error('Say which server: PACER_SERVER=http://127.0.0.1:<port>'); process.exit(1) }
const args = process.argv.slice(2), of = (a) => (args.includes(a) ? args[args.indexOf(a) + 1] : undefined), why = of('--why'), plan = args.includes('--plans') && await plans(), run = Date.now().toString(36)
const me = Object.assign(await as(of('--as') ?? 'many_7'), { handle: of('--as') ?? 'many_7' }), rows = []
async function did(name, path, ...a) {
  const t = performance.now(), r = await me.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(plan ? { 'X-Asked': '1' } : {}) }, body: JSON.stringify(Object.fromEntries(a.flatMap((v, i) => (v === undefined ? [] : [[i, v]])))) }), text = await r.text(), cost = JSON.parse(r.headers.get('x-cost') ?? '[]')
  rows.push({ name, status: r.status, asks: cost.length, read: cost.reduce((n, x) => n + x[0], 0), wrote: cost.reduce((n, x) => n + x[1], 0), db: cost.reduce((n, x) => n + x[2], 0), ms: performance.now() - t })
  if (why && name.includes(why)) for (const x of cost) console.log(`${String(x[0]).padStart(8)} read ${String(x[1]).padStart(6)} wrote ${x[2].toFixed(1).padStart(6)} ms  ${x[3]}`)
  try { const v = JSON.parse(text); if (plan) await plan.look(name, v.asked ?? []); if (v.error) console.log(`${name}: ${v.error.code}: ${v.error.message}`); return v.value } catch { return text }
}
const lap = 'many-1', track = 'many-1'
// The invented tracks have the outline of one of the sample's: what was driven there goes round them all.
const beside = (await me.ask('social/trackLaps', track)).items[0].id, all = await me.ask('social/tracks'), line = JSON.stringify(all.find((t) => t.id === track).outline), given = (await me.ask('social/trackLaps', all.find((t) => !t.id.startsWith('many-') && JSON.stringify(t.outline) === line).id)).items.find((x) => !x.trace.logger && !x.id.startsWith('many-'))
await did('like a lap 9,000 liked', 'social/like', lap, true)
await did('and take it back', 'social/like', lap, false)
await did('save it', 'social/save', lap, true)
await did('and take it back', 'social/save', lap, false)
const c = await did('comment under 4,000 others', 'social/comment', lap, `Said ${run}`)
if (c) { await did('like that comment', 'social/likeComment', c.id, true); await did('change it', 'social/editComment', c.id, `Said again ${run}`); await did('delete it', 'social/deleteComment', c.id) }
await did('react at a place', 'community/places/reactAt', lap, 100, 'fire')
await did('follow who 14,000 follow', 'social/follow', 'many_1', false)
await did('and again', 'social/follow', 'many_1', true)
await did('mute them', 'social/mute', 'many_1', true)
await did('and no more', 'social/mute', 'many_1', false)
await did('block somebody', 'social/block', 'many_9', true)
await did('and no more', 'social/block', 'many_9', false)
await did('join the largest club', 'social/joinClub', 'many-club-1', false)
await did('and again', 'social/joinClub', 'many-club-1', true)
const at = Date.now(), ch = await did('make a challenge', 'social/makeChallenge', { title: `Try ${run}`, trackId: track, vehicleClass: 'Rental', startsAt: at, endsAt: at + 864e5 })
const p = await did('share a lap at the fullest track', 'social/share', { key: `w-${run}`, track: { id: track }, lapTimeS: Math.round(given.trace.t.at(-1) * 1000) / 1000, trace: given.trace, vehicleClass: 'Rental', conditions: 'Dry', caption: '', visibility: 'public' })
if (p) {
  await did('show it to followers alone', 'social/setVisibility', p.id, 'followers')
  await did('and to everybody', 'social/setVisibility', p.id, 'public')
  await did('change its words', 'social/editPost', p.id, { caption: 'Other words' })
  const s = await did('tell a story of it', 'community/stories/addStory', { key: `w-${run}`, attach: { kind: 'lap', postId: p.id } })
  if (s) await did('take the story away', 'community/stories/removeStory', s.id)
  await did('compare it', 'community/analyses/postAnalysis', { a: beside, b: p.id, title: 'Two laps', text: '', notes: [{ atM: 50, text: 'Here' }], visibility: 'public' })
  await did('delete the lap', 'social/remove', p.id)
}
if (ch) await did('delete the challenge', 'social/dropChallenge', ch.id)
await did('look at a story', 'community/stories/seenStory', 'many-3')
await did('write in a long conversation', 'community/messages/send', 'many-1', { text: 'Hello' })
await did('read it', 'community/messages/readThread', 'many-1', Date.now())
await did('Activity is read', 'social/seen', Date.now())
await did('set a goal', 'social/setGoal', { trackId: track, vehicleClass: 'Rental', timeS: 30 })
await did('change the name', 'social/updateMe', { name: 'Somebody Else', handle: me.handle })
if (args.includes('--close')) { await did('take everything out', 'more/account/takeOut'); await did('close the account', 'more/account/close', me.handle, true) }
rows.sort((a, b) => b.read + b.wrote - a.read - a.wrote)
console.log('    read   wrote  statements  in D1 ms  whole ms')
for (const r of rows) console.log(`${String(r.read).padStart(8)}  ${String(r.wrote).padStart(6)}  ${String(r.asks).padStart(10)}  ${r.db.toFixed(1).padStart(8)}  ${r.ms.toFixed(0).padStart(8)}  ${r.name}${r.status === 200 ? '' : `  ANSWERED ${r.status}`}`)
if (plan) plan.say()
process.exit()
