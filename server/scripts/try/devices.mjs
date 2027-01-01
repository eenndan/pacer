// Two devices, one account (SRV-99.40): phone and laptop read the same, each changes something else in it, and both send their whole form. Both changes are there; what was changed on both is told to the second, who loses nothing and
// may save it over the other. And the same sent twice, for its answer was lost: it is there once. AS_BEFORE=1 sends the forms as they were sent before, without what they began with: then each of the first questions is red.
import { BASE, as, done, monthOld, ok, sampleDrive, samplePair } from '../client.mjs'
import { webm } from '../files.mjs'
const at_ = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at_)).json()).result[0].uuid, db = async (sql) => { const a = await (await fetch(`${at_}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${sql}: ${a.errors[0].message}`); return a.result.at(-1).results.rows }
const same = (what, a, b) => { const is = JSON.stringify(a) === JSON.stringify(b); ok(what, is); if (!is) console.log('     is ', JSON.stringify(a), '\n     not', JSON.stringify(b)) }
const run = Date.now().toString(36).slice(-6), h = (x) => `dev_${x}_${run}`, DAY = 864e5, BEFORE = !!process.env.AS_BEFORE
/** The form as it is sent: all it has, what is changed in it, and what it began with. */
const form = (was, change) => ({ ...was, ...change, ...(BEFORE ? {} : { was }) })
const phone = await as(h('pat')), laptop = await as(h('pat')), other = await as(h('oli')); await monthOld(phone, other)
const tracks = await phone.ask('social/tracks'), [t1, t2] = tracks.map((t) => t.id)
/** `was` is read by both; the phone sends `a`, then the laptop, whose form was open before that, `b`; then it changes `a` too. `now`: how it stands. */
async function both(what, was, a, b, send, now) {
  const pick = (o, of) => Object.fromEntries(Object.keys(of).map((k) => [k, o[k] ?? null]))
  await send(phone, form(was, a)); const r = await send(laptop, form(was, b)), is = await now()
  same(`${what}: each device changed something else, and both are there`, [r.error?.message, pick(is, { ...a, ...b })], [undefined, pick({ ...a, ...b }, { ...a, ...b })])
  if (BEFORE) return
  // The laptop's form still has what stood there first.
  const [k] = Object.keys(a), mine = 'Mine', no = await send(laptop, form(was, { [k]: mine })), stands = await now()
  same(`${what}: changed on both, the second is told so, and nothing is written over`, [no.error?.code, no.error?.message.includes('Save again'), pick(no.error?.now ?? {}, { [k]: 1 }), pick(stands, a)], ['changed', true, pick(a, { [k]: 1 }), pick(a, a)])
  const yes = await send(laptop, { ...was, [k]: mine, was: { ...was, ...no.error?.now } }), last = await now()
  same(`${what}: saved once more it is as they want it, and the rest stays`, [yes.error?.message, pick(last, { [k]: 1 }), pick(last, b)], [undefined, { [k]: mine }, pick(b, b)])
  await send(laptop, { ...was, [k]: mine, was: { ...was, ...no.error?.now } }); same(`${what}: the same once more, for the answer was lost: as it was`, pick(await now(), { [k]: 1, ...b }), pick({ [k]: mine, ...b }, { [k]: 1, ...b }))
}

// ---- the profile
{ const me = await phone.ask('social/me'), was = { handle: me.handle, name: me.name, bio: '', kart: '', homeTrackId: null, vehicleClass: null }
  await both('profile', was, { bio: 'From the phone' }, { vehicleClass: 'Senior', kart: 'X30' }, (d, f) => d.raw('social/updateMe', f), async () => phone.ask('social/me'))
  const at = await phone.ask('social/me'), f = (o) => form({ handle: at.handle, name: at.name, bio: at.bio, kart: at.kart, homeTrackId: null, vehicleClass: at.vehicleClass }, o), two = await Promise.all([phone.raw('social/updateMe', f({ bio: 'At once' })), laptop.raw('social/updateMe', f({ kart: 'KZ' }))]), n = await phone.ask('social/me')
  same('profile: both sent in the same moment', [two.map((r) => r.error?.message), n.bio, n.kart], [[undefined, undefined], 'At once', 'KZ']) }

// ---- a lap: its words, its class, what it was driven with
const g = await sampleDrive(), lap = await phone.ask('social/share', { track: { name: `Devices ${run}` }, lapTimeS: g.lapTimeS, trace: g.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: 'First', visibility: 'public', setup: { kartType: 'KZ' } }).catch(async () => phone.ask('social/share', { track: { name: `Devices ${run}` }, lapTimeS: g.lapTimeS, trace: g.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: 'First', visibility: 'public' }))
{ const sent = ({ was, caption, vehicleClass, conditions, ...setup }) => ({ caption, vehicleClass, conditions, setup: { kartType: null, tyres: null, weightKg: null, ...setup }, ...(was ? { was } : {}) }), now = async () => { const p = await phone.ask('social/post', lap.id); return { caption: p.caption, conditions: p.conditions, vehicleClass: p.vehicleClass, ...p.setup } }
  await both('lap', { caption: 'First', vehicleClass: 'Senior', conditions: 'Dry', ...lap.setup }, { caption: 'From the phone' }, { conditions: 'Damp', weightKg: 80, weightFor: 'private' }, (d, f) => d.raw('social/editPost', lap.id, sent(f)), now)
  // The weight and who sees it are one: a new weight never goes to those who were chosen for the old one.
  const at = await now(), was = { caption: at.caption, vehicleClass: at.vehicleClass, conditions: at.conditions, kartType: at.kartType ?? null, tyres: at.tyres ?? null, weight: { kg: at.weightKg, for: at.weightFor } }, weigh = (d, weightKg, weightFor) => d.raw('social/editPost', lap.id, { caption: at.caption, setup: { kartType: at.kartType ?? null, tyres: null, weightKg, weightFor }, ...(BEFORE ? {} : { was }) })
  await weigh(phone, 80, 'public'); const r = await weigh(laptop, 91, 'private'), n = await now(); same('lap: another weight on one, another audience on the other: the second is told', [r.error?.code, n.weightKg, n.weightFor], ['changed', 80, 'public'])
  await phone.ask('social/editPost', lap.id, { conditions: 'Dry' }) }
// As it was typed and as it is kept are not the same letters: one's own words, sent once more, are not somebody else's.
{ const me = await phone.ask('social/me'), was = { handle: me.handle, bio: me.bio }, f = { handle: me.handle.toUpperCase(), bio: 'With a space after it ', ...(BEFORE ? {} : { was }) }, one = await phone.raw('social/updateMe', f), two = await phone.raw('social/updateMe', f), n = await phone.ask('social/me')
  same('profile: with a space after it and a username in capitals, sent twice', [one.error?.message, two.error?.message, n.handle, n.bio], [undefined, undefined, me.handle, 'With a space after it']) }

// ---- a comment: one text
{ const c = await phone.ask('social/comment', lap.id, 'One'); await phone.ask('social/editComment', c.id, 'Two', 'One'); const r = await laptop.raw('social/editComment', c.id, 'Three', ...(BEFORE ? [] : ['One'])), text = async () => (await phone.ask('social/comments', lap.id)).find((x) => x.id === c.id).text
  same('comment: changed on both, the second is told', [r.error?.code, r.error?.now, await text()], ['changed', { text: 'Two' }, 'Two'])
  await laptop.ask('social/editComment', c.id, 'Three', 'Two'); await laptop.ask('social/editComment', c.id, 'Three', 'Two'); same('comment: and may write it over', await text(), 'Three')
  // The answer to the first was lost, and by the time it is asked again the other device had changed it.
  await laptop.ask('social/editComment', c.id, 'Four', 'Three'); await phone.ask('social/editComment', c.id, 'Five', 'Four'); const late = await laptop.raw('social/editComment', c.id, 'Four', ...(BEFORE ? [] : ['Three'])); same('comment: asked once more after the other device changed it, it does not go back', [late.error?.code, await text()], ['changed', 'Five']) }

// ---- a club, what it asks about, and a challenge
const club = await phone.ask('social/makeClub', { name: `Devices ${run}`, about: 'First', homeTrackId: t1 })
await both('club', { name: club.name, about: 'First', homeTrackId: t1 }, { about: 'From the phone' }, { homeTrackId: t2 }, (d, f) => d.raw('social/editClub', club.id, f), async () => { const k = await phone.ask('social/club', club.id); return { name: k.name, about: k.about, homeTrackId: k.homeTrack?.id } })
{ const on = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10), p = await phone.ask('more/clubs/tell', club.id, { text: 'Who comes?', on: on(5), at: '18:00' }), was = { text: 'Who comes?', on: on(5), at: '18:00', trackId: null, attach: null }, send = (d, o) => d.raw('more/clubs/change', p.id, { ...o, ...(BEFORE ? {} : { was }) }), now = async () => { const x = (await phone.ask('more/clubs/posts', club.id)).items.find((i) => i.id === p.id); return [x.text, x.day.on, x.day.at] }
  await send(phone, { at: '19:00' }); await send(laptop, { text: 'Lights are on' }); same('a day that is asked about: the time from one, the words from the other', await now(), ['Lights are on', on(5), '19:00'])
  const r = await send(laptop, { at: '17:00' }); same('and its time on both: the second is told', [r.error?.code, r.error?.now, (await now())[2]], ['changed', { at: '19:00' }, '19:00'])
  // In the same moment: what the phone changes is there after the laptop's was decided and before it is written. Who said they come hears of the day as it is, and not as it never was.
  await other.ask('social/joinClub', club.id); await other.ask('more/clubs/answer', p.id, { yes: true })
  const id = (await phone.ask('social/me')).id, x = (await phone.ask('more/clubs/posts', club.id)).items.find((y) => y.id === p.id), is = { text: x.text, on: x.day.on, at: x.day.at, trackId: x.day.track?.id ?? null, attach: null }, between = async (what, ask) => {
    const name = `devices_${run}`, body = `WHEN instr(NEW.key, 'club-change|${id}|') = 1 BEGIN ${what}; END`; await db(`CREATE TRIGGER ${name}_i AFTER INSERT ON limits ${body}`); await db(`CREATE TRIGGER ${name}_u AFTER UPDATE ON limits ${body}`)
    try { return await ask() } finally { await db(`DROP TRIGGER ${name}_i`); await db(`DROP TRIGGER ${name}_u`) }
  }, slip = (o, at) => between(`UPDATE club_posts SET at_time = '${at}' WHERE id = '${p.id}'`, () => laptop.raw('more/clubs/change', p.id, { ...o, ...(BEFORE ? {} : { was: is }) })), news = async () => db(`SELECT COUNT(*) FROM news WHERE key = 'club-changed:${p.id}'`).then((r) => r[0][0]), had = await news()
  const no = await slip({ at: '10:00' }, '11:00'); same('a day changed on both in the same moment: the second is told, the first is there, and nobody hears of what never was', [no.error?.code, no.error?.now, (await now())[2], await news()], ['changed', { at: '11:00' }, '11:00', had])
  is.at = '11:00'; const yes = await slip({ text: 'Bring rain tyres' }, '12:00'); same('the words on one, the time on the other, in the same moment: both are there', [yes.error?.message, await now()], [undefined, ['Bring rain tyres', on(5), '12:00']]) }
{ const x = await phone.ask('social/makeChallenge', { title: `Devices ${run}`, trackId: t1, vehicleClass: 'Senior', endsAt: Date.now() + 9 * DAY }), was = { title: x.title, trackId: t1, vehicleClass: 'Senior', conditions: null, startsAt: x.startsAt, endsAt: x.endsAt }
  await both('challenge', was, { title: 'From the phone' }, { endsAt: x.endsAt + DAY, conditions: 'Wet' }, (d, f) => d.raw('social/editChallenge', x.id, f), async () => { const n = await phone.ask('social/challenge', x.id); return { title: n.title, endsAt: n.endsAt, conditions: n.conditions } }) }

// ---- a collection
{ const s = await phone.ask('community/collections/putCollection', { title: 'First', about: '', visibility: 'private' }), was = { title: 'First', about: '', visibility: 'private' }
  await both('collection', was, { title: 'From the phone' }, { visibility: 'public', about: 'Rain' }, (d, f) => d.raw('community/collections/putCollection', { id: s.id, ...f }), () => phone.ask('community/collections/collectionOf', s.id))
  const two = await samplePair(); await Promise.all([phone.ask('community/collections/collect', s.id, two[0].id), laptop.ask('community/collections/collect', s.id, two[1].id)]); await laptop.ask('community/collections/orderLaps', s.id, [two[1].id])
  same('collection: a lap put in on each, and put in order where one was not seen yet', (await phone.ask('community/collections/collectionOf', s.id)).items.length, 2) }

// ---- a comparison and a review
{ const [a, b] = await samplePair(), x = await phone.ask('community/analyses/postAnalysis', { a: a.id, b: b.id, title: 'First', text: '', notes: [{ atM: 50, text: 'Here' }], visibility: 'private' }), was = { title: 'First', text: '', notes: x.notes.map(({ id: _, ...n }) => n), visibility: 'private' }
  await both('comparison', was, { title: 'From the phone' }, { text: 'Later on the brake' }, (d, f) => d.raw('community/analyses/editAnalysis', x.id, f), () => phone.ask('community/analyses/analysis', x.id))
  const note = (text) => [...was.notes, { atM: 90, text }], put = (d, notes) => d.raw('community/analyses/editAnalysis', x.id, form(was, { notes })); await put(phone, note('From the phone')); const r = await put(laptop, note('From the laptop'))
  same('comparison: a note on each: the second is told, and the first is there', [r.error?.code, (await phone.ask('community/analyses/analysis', x.id)).notes.map((n) => n.text)], ['changed', ['Here', 'From the phone']]) }
{ const theirs = await other.ask('social/share', { track: { name: `Devices ${run}` }, lapTimeS: g.lapTimeS, trace: g.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' }), q = await other.ask('community/reviews/askReview', { postId: theirs.id, ask: 'Where?', to: { handles: [h('pat')] } }), n = { atM: 50, kind: 'try', text: 'Later' }, v = await phone.ask('community/reviews/sendReview', q.id, { notes: [n], first: 1, summary: 'First' }), was = { notes: [n], first: 1, summary: 'First' }
  await both('review', was, { summary: 'From the phone' }, { first: 3 }, (d, f) => d.raw('community/reviews/changeReview', v.id, f), async () => (await phone.ask('community/reviews/reviewRequest', q.id)).reviews[0]) }


// ---- a comparison with a voice: what is typed of it is its words, and the form that did not touch them leaves them alone
{ const [a, b] = await samplePair(), look = { view: 'wipe', wipe: 0.5, wipeAxis: 'x', mix: 0.5, pip: { corner: 'tl', big: 0 }, zoom: { k: 1, x: 0.5, y: 0.5 } }
  const x = await phone.raw('community/analyses/postAnalysis', { a: a.id, b: b.id, title: 'With a voice', text: '', notes: [], visibility: 'private', talk: { v: 1, ms: 4000, first: { f: 0, playing: true, rate: 1, lock: 'place', span: [0, 1], look, ink: [] }, events: [], words: 'First words', sound: 'audio/webm' }, sound: await phone.put(webm()) })
  if (x.error) ok(`a comparison with a voice: ${x.error.message}`, false)
  else { const id = x.value.id, was = { title: 'With a voice', text: '', notes: [], visibility: 'private', words: 'First words' }, send = (d, o) => d.raw('community/analyses/editAnalysis', id, { ...o, ...(BEFORE ? {} : { was }) }), now = async () => { const n = await phone.ask('community/analyses/analysis', id); return [n.title, n.talk.words] }
    await send(phone, { talk: { words: 'Put right on the phone' } }); const r = await send(laptop, { title: 'From the laptop', talk: { words: 'First words' } }); same('comparison: what the voice says from one, the title from the other', [r.error?.message, await now()], [undefined, ['From the laptop', 'Put right on the phone']])
    const no = await send(laptop, { talk: { words: 'Mine' } }); same('comparison: what the voice says on both: the second is told', [no.error?.code, no.error?.now, (await now())[1]], ['changed', { words: 'Put right on the phone' }, 'Put right on the phone']) } }

// ---- stories kept in one highlight
{ const story = (n) => phone.ask('community/stories/addStory', { attach: { kind: 'lap', postId: lap.id }, key: `story-${run}-${n}` }), [a, b, c] = [await story(1), await story(2), await story(3)], k = await phone.ask('community/stories/putHighlight', { title: 'Best', storyIds: [a.id] }), was = { title: 'Best', storyIds: [a.id] }, put = (d, id) => d.ask('community/stories/putHighlight', { id: k.id, ...form(was, { storyIds: [a.id, id] }) })
  await put(phone, b.id); await put(laptop, c.id); await put(laptop, c.id)
  same('a highlight: a story put in on each, and one of them asked twice', (await phone.ask('community/stories/highlights', h('pat'))).find((x) => x.id === k.id).stories.map((s) => s.id).sort(), [a.id, b.id, c.id].sort()) }

// ---- the page's own records with a list in them (keeps.ts)
{ const id = `me|devices ${run}`, corner = (n, words) => ({ id: `k${n}`, n, left: true, at: 1000 + n, ...(words ? { words } : {}) }), card = (at, ...corners) => ({ id, by: 'me', at, name: 'Devices', corners }), T = Date.now() - 6e4, first = card(1, corner(1), corner(2))
  const put = (d, at, v, was) => d.ask('more/kept/put', [{ c: 'session-cards', id, v, at, ...(was === undefined || BEFORE ? {} : { was }) }]), now = async () => (await phone.ask('more/kept/since')).records.find((r) => r.c === 'session-cards' && r.id === id)?.v?.corners.map((k) => k.n + (k.words ?? '')) ?? null
  await put(phone, T, first, null)
  // Without a line between them: the phone picks a third and takes the first off, the laptop writes something at the second.
  await put(phone, T + 1000, card(2, corner(2), corner(3)), first); await put(laptop, T + 2000, card(3, corner(1), corner(2, ' later')), first)
  same('the card for the next session: a corner from one, words from the other, and what was taken off stays off', await now(), ['2 later', '3'])
  await put(laptop, T + 2000, card(3, corner(1), corner(2, ' later')), first); same('sent once more, for the answer was lost', await now(), ['2 later', '3'])
  const both_ = card(4, corner(2, ' later'), corner(3)); await put(phone, T + 9000, null, both_); same('emptied on one, with the other unchanged: it is gone', await now(), null)
  // The same corner on both, each under a name of its own; and a laptop whose clock is ten minutes slow.
  const own = (id, words) => ({ ...corner(7, words), id }); await put(phone, T + 10000, card(5, corner(2)), null); await put(phone, T + 11000, card(6, corner(2), own('p7')), card(5, corner(2))); await put(laptop, T + 12000, card(7, corner(2), own('l7', ' brake')), card(5, corner(2)))
  same('the same corner picked on both is there once, with its words', await now(), ['2', '7 brake'])
  const stands = (await phone.ask('more/kept/since')).records.find((r) => r.c === 'session-cards' && r.id === id).v; await put(laptop, T - 6e5, { ...stands, corners: stands.corners.slice(0, 1) }, stands); same('from a device whose clock is slow, made from what stands here: it counts', await now(), ['2'])
  { const s = card(8, corner(2)); await put(phone, Date.now(), s, stands); const base = (await phone.ask('more/kept/since')).records.find((r) => r.c === 'session-cards' && r.id === id).v; await Promise.all([3, 4, 5].map((n, i) => put(i % 2 ? laptop : phone, Date.now() + i, { ...base, corners: [...base.corners, corner(n)] }, base))); same('three in the same moment: none is lost', (await now()).sort(), ['2', '3', '4', '5']) }
  // `sent`: what went up before and was never answered. It got there, and by then it is another way here: what was put on and taken off again stays off, and what the other device put on meanwhile stays.
  { const at = Date.now(), at_ = (await phone.ask('more/kept/since')).records.find((r) => r.c === 'session-cards' && r.id === id).v, one = { ...at_, corners: [corner(2)] }, two = { ...at_, corners: [corner(2), corner(8)] }, lost = (d, n, v, was, sent) => d.ask('more/kept/put', [{ c: 'session-cards', id, v, at: at + n, was, ...(BEFORE ? {} : { sent }) }])
    await put(phone, at, one, at_); await lost(phone, 1, two, one); await put(laptop, at + 2, { ...two, corners: [...two.corners, corner(9)] }, two); await lost(phone, 3, one, one, [two]); same('a corner put on, its answer lost, and taken off: it stays off, and the other device\'s stays', await now(), ['2', '9'])
    await put(phone, Date.now(), one, { ...at_, corners: [corner(2), corner(9)] }); await lost(phone, 9, two, one, [two]); same('it never got there: it is put on', await now(), ['2', '8'])
    await lost(laptop, 20, { ...at_, corners: [corner(8)] }, two); await lost(laptop, 21, two, two, [{ ...at_, corners: [corner(8)] }]); same('taken off, its answer lost, and put on again: it is there', await now(), ['2', '8']) }
  const off = (d, at, l, was) => d.ask('more/kept/put', [{ c: 'badge-off', id: 'me', v: { id: 'me', off: l }, at, ...(BEFORE ? {} : { was: was && { id: 'me', off: was } }) }]); await off(phone, T, ['rain'], null); await off(phone, T + 1000, ['rain', 'fast'], ['rain']); await off(laptop, T + 2000, ['rain', 'night'], ['rain'])
  same('badges put away on each', (await phone.ask('more/kept/since')).records.find((r) => r.c === 'badge-off').v.off, ['rain', 'fast', 'night']) }

// ---- the same twice, of what has no key of its own
{ const twice = async (path, ...a) => { const one = await phone.raw(path, ...a), two = await phone.raw(path, ...a); return [one.error?.message, two.error?.message] }, no = [undefined, undefined]
  same('a goal', [await twice('social/setGoal', { trackId: t1, vehicleClass: 'Senior', timeS: 20.5 }), (await phone.ask('social/goals')).filter((x) => x.targetS === 20.5 || x.timeS === 20.5).length], [no, 1])
  const th = await Promise.all([phone, laptop].map((d) => d.ask('community/messages/startThread', [h('oli')]))); same('a talk begun on both at once is one', th[0].id === th[1].id, true)
  await twice('social/follow', h('oli')); same('followed twice: told once', (await other.ask('social/activity')).items.filter((i) => i.kind === 'follow').length, 1)
  await twice('social/report', 'lap', (await samplePair())[0].id, 'Something else'); same('reported twice: one report', (await phone.ask('social/reports')).length, 1) }
done()
