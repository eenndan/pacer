// Accounts (SRV-2): codes, sessions, profile, privacy, take out, close. Passkeys need a browser: web/scripts/online/signin.mjs.
import { BASE, as, done, ok, sampleDrive } from '../client.mjs'
const salt = Math.random().toString(36).slice(2, 9), mail = (n) => `account_${n}_${salt}@example.test`
const codeFor = async (who, to) => /\d{6}/.exec((await who.ask('more/account/outbox', to)).find((m) => /^\d{6} /.test(m.subject)).subject)[0]
const other = (code) => String((+code + 1) % 1e6).padStart(6, '0')
const enter = async (who, to) => { const of = await who.ask('more/account/sendCode', to); return who.ask('more/account/enterCode', to, await codeFor(who, to), 'sign-in', of) }

const amy = await as(), to = mail('amy')
const first = await enter(amy, to.toUpperCase()), state = await amy.ask('more/account/state')
ok('a new address makes an account that has no name yet', first.fresh && state.fresh && state.email === to && state.proven && /^driver_/.test(state.me.handle))
ok('the answer to a code is the same for an address that is known and one that is not', (await Promise.all([to, mail('nobody')].map(async (m) => (await as()).raw('more/account/sendCode', m)))).every((r) => Object.keys(r).join() === 'value' && /^[0-9a-f-]{36}$/.test(r.value)))
const handle = `account_${salt}`, me = await amy.ask('social/signIn', { handle: ` @${handle.toUpperCase()} `, name: 'Amy\u202e  A', avatarSeed: 7 })
ok('name and handle as the page keeps them', me.handle === handle && !me.name.includes('\u202e') && !(await amy.ask('more/account/state')).fresh)
ok('a known address comes back as itself', await (async () => { const b = await as(); const r = await enter(b, to); return !r.fresh && (await b.ask('social/me')).id === me.id })())

// The other one of two addresses (SRV-101): the empty account goes at once, and nothing that is anybody's does by the same press.
const ian = await as(), ja = mail('ian'), there = async (id) => (await as()).raw('social/user', id), unmade = async (who) => { await who.ask('more/account/unmake'); return who.fails('signed-out', 'more/account/unmake') }
await enter(ian, ja); const bareIan = (await ian.ask('more/account/state')).me.handle
ok('an account without a name and with nothing in it is taken away by a press', await unmade(ian) && !!(await there(bareIan)).error)
await enter(ian, ja); const boldIan = (await ian.ask('more/account/state')).me, ownLap = await sampleDrive()
await ian.ask('social/share', { track: { name: `Unmade ${salt}` }, lapTimeS: ownLap.lapTimeS, trace: ownLap.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
ok('one without a name that has a lap is not: it is signed out of alone', await unmade(ian) && !(await there(boldIan.handle)).error && (await enter(ian, ja)).fresh && (await ian.ask('social/me')).id === boldIan.id)
// Each by itself, of somebody without a name: a review, a duel or a report went with the account at once, and the one it was for lost it (SRV-98).
const lia = await as(`account_lia_${salt}`), hers = await lia.ask('social/share', { track: { name: `Unmade ${salt}` }, lapTimeS: ownLap.lapTimeS, trace: ownLap.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' }), herStory = await lia.ask('community/stories/addStory', { attach: { kind: 'lap', postId: hers.id } })
const DID = { review: ['community/reviews/reviewLap', hers.id, { notes: [{ atM: 10, kind: 'try', text: 'Brake later' }], first: 1, summary: '' }], reaction: ['community/places/reactAt', hers.id, 20, 'fire'], 'answer to a story': ['community/stories/reactToStory', herStory.id, 'fire'],
  duel: ['community/duels/askDuel', { handle: `account_lia_${salt}`, trackId: hers.track.id, vehicleClass: 'Senior', format: 'best', days: 7 }], challenge: ['social/makeChallenge', { title: `Unmade ${salt}`, trackId: hers.track.id, vehicleClass: 'Senior', endsAt: Date.now() + 864e5 }],
  report: ['social/report', 'lap', hers.id, 'Spam', 'Not a lap'], 'driver kept': ['community/drivers/keepDriver', `account_lia_${salt}`, true], comment: ['social/comment', hers.id, 'Smooth', 10], 'lap saved': ['social/save', hers.id, true], 'person blocked': ['social/block', `account_lia_${salt}`] }
const lost = (await Promise.all(Object.entries(DID).map(async ([what, [path, ...a]], i) => { const w = await as(), m = mail(`did${i}`); await enter(w, m); const id = (await w.ask('social/me')).id; await w.ask(path, ...a); await w.ask('more/account/unmake'); return (await enter(w, m), (await w.ask('social/me')).id === id) ? '' : what }))).filter(Boolean)
ok(`nor one that has done anything here: ${lost.length ? `gone with ${lost.join(', ')}` : Object.keys(DID).length}`, !lost.length)
const eva = await as(), looked = mail('looked'); await enter(eva, looked); const evas = (await eva.ask('social/me')).id
await eva.ask('community/stories/seenStory', herStory.id); await eva.ask('social/post', hers.id); await eva.ask('more/account/unmake'); await enter(eva, looked)
ok('one that has only looked goes', (await eva.ask('social/me')).id !== evas)
const amyToo = await as(); await enter(amyToo, to)
ok('nor one with a name, whatever it has', await unmade(amyToo) && (await there(handle)).value.user.id === me.id)

// What was done in one's name (SRV-101): each kind once, nobody else's, and what was taken back no more.
const [una, ola] = await Promise.all(['una', 'ola'].map((x) => as(`account_${x}_${salt}`))), unaH = `account_una_${salt}`, olaH = `account_ola_${salt}`, laps = await Promise.all([una, ola].map((w, i) => w.ask('social/share', { track: { name: `Lately ${salt}` }, lapTimeS: ownLap.lapTimeS + i, trace: { ...ownLap.trace, t: ownLap.trace.t.map((t, k, all) => (k === all.length - 1 ? ownLap.lapTimeS + i : t)) }, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' }).catch(() => null)))
await una.ask('social/follow', olaH, true); const talk = await una.ask('community/messages/startThread', [olaH]), wordToo = await una.ask('community/messages/send', talk.id, { key: `lately-${salt}-1`, text: 'Send me sixty' }); await ola.ask('community/messages/send', talk.id, { key: `lately-${salt}-2`, text: 'Where to?' })
const under = await una.ask('social/comment', laps[1]?.id ?? laps[0].id, 'Not me'), club = await una.ask('social/makeClub', { name: `Lately ${salt}`, about: '', homeTrackId: laps[0].track.id }), kinds = async (w) => (await w.ask('more/account/lately')).map((x) => `${x.what} ${x.text}`.trim()).sort().join()
ok('what was done in one\'s name is told, each once and nobody else\'s', await kinds(una) === ['club', 'comment Not me', 'follow', 'lap', 'message Send me sixty'].join() && !(await kinds(ola)).includes('sixty') && (await una.ask('more/account/lately')).every((x) => x.id && x.whom))
await una.ask('more/undo/unsend', wordToo.id); await una.ask('social/deleteComment', under.id)
ok('what was taken back is in it no more, and nobody signed out is told anything', await kinds(una) === ['club', 'follow', 'lap'].join() && await (await as()).fails('signed-out', 'more/account/lately'))
ok('a browser that was signed out from elsewhere is told so, and one that never was in is not', await (async () => { const x = await as(unaH), y = await as(unaH); await x.ask('more/account/endSession', 'others'); const s = await y.ask('more/account/state'); return s.me === null && s.ended === true && !(await (await as()).ask('more/account/state')).ended && !!(await x.ask('more/account/state')).me })())

const eve = await as(), at = mail('eve')
const of = await eve.ask('more/account/sendCode', at)
const right = await codeFor(eve, at)
const mean = await as(), its = await mean.ask('more/account/sendCode', at)
for (const of of [undefined, null, '', 'x', its, [its]]) for (let i = 0; i < 5; i++) await mean.raw('more/account/enterCode', at, other(right), 'sign-in', of)
ok('nobody else can try it, with the right code neither', await mean.fails('invalid', 'more/account/enterCode', at, right, 'sign-in', its) && await mean.fails('invalid', 'more/account/enterCode', at, right))
ok('nor use up its tries, nor put another in its place', await (async () => { const w = await as(); return !(await w.raw('more/account/enterCode', at, right, 'sign-in', of)).error })())
const of2 = await eve.ask('more/account/sendCode', at), right2 = await codeFor(eve, at)
for (let i = 0; i < 5; i++) await eve.raw('more/account/enterCode', at, other(right2), 'sign-in', of2)
ok('after five wrong tries the right code is dead too', await eve.fails('invalid', 'more/account/enterCode', at, right2, 'sign-in', of2))
const of3 = await eve.ask('more/account/sendCode', at)
const old = await codeFor(eve, at)
const of4 = await eve.ask('more/account/sendCode', at), now = await codeFor(eve, at), three = mail('three'), many = await Promise.all(Array.from({ length: 5 }, () => eve.raw('more/account/sendCode', three)))
ok('three are alive at most, also when asked for at once', many.filter((r) => !r.error).length === 3 && many.filter((r) => r.error?.code === 'unavailable').length === 2)
ok('an earlier one is good beside the later, each with its own', (old === now || await eve.fails('invalid', 'more/account/enterCode', at, old, 'sign-in', of4)) && !(await (await as()).raw('more/account/enterCode', at, old, 'sign-in', of3)).error)
const eves = await Promise.all([1, 2, 3].map(async () => { const w = await as(); return (await w.raw('more/account/enterCode', at, now, 'sign-in', of4)).error ? 0 : 1 }))
ok('a code works once, for three at once too', eves.reduce((a, b) => a + b) === 1)
ok('hostile arguments', (await Promise.all([['more/account/sendCode', 'a@b.cc\r\nBcc: x@y.zz'], ['more/account/sendCode', { a: 1 }], ['more/account/sendCode', to, 'staff'], ['more/account/enterCode', to, ['1']], ['more/account/enterPasskey', { id: '../x' }], ['more/account/enterPasskey', null]].map(([p, ...a]) => eve.fails('invalid', p, ...a)))).every(Boolean))
const flood = mail('flood'), sent = []
for (let i = 0; i < 8; i++) sent.push(!(await eve.once('more/account/sendCode', flood)).error)
ok('an address gets only so many mails', sent.filter(Boolean).length <= 6 && !sent.at(-1))

const bob = await as(`account_b${salt}`)
ok("another's handle is taken, and so is a reserved one", (await bob.fails('taken', 'social/updateMe', { handle, name: 'B' })) && (await bob.fails('taken', 'social/updateMe', { handle: 'support', name: 'B' })))
ok('a profile refuses what it does not know', (await bob.fails('invalid', 'social/updateMe', { handle: `account_b${salt}`, name: 'B', staff: 1 })) && (await bob.fails('invalid', 'social/updateMe', { handle: 'x', name: 'B' })) && (await bob.fails('not-found', 'social/updateMe', { handle: `account_b${salt}`, name: 'B', homeTrackId: 'nowhere' })))
{ const long = 'Maximiliane Freifrau von Hohenstein-Gerstenbergerin zu Aubach'; await amy.ask('social/updateMe', { handle, name: long }); ok('a name has 60 letters and no more', long.length > 60 && (await amy.ask('social/me')).name === long.slice(0, 60)) }
await Promise.all([amy.ask('social/updateMe', { handle, name: 'Amy', bio: 'one' }), amy.ask('social/updateMe', { handle, name: 'Amy', kart: 'two' })])
const both = await amy.ask('social/me')
ok('two halves at once are both kept', both.bio === 'one' && both.kart === 'two' && both.avatarSeed === 7)
const race = await Promise.all([amy, bob].map(async (w) => !(await w.raw('social/updateMe', { handle: `account_r${salt}`, name: 'R' })).error))
ok('two for one handle: one gets it', race.filter(Boolean).length === 1)
await amy.raw('social/updateMe', { handle, name: 'Amy' })
await amy.ask('social/setPrivacy', { comments: 'followers' })
ok('privacy: what is not named stays', JSON.stringify(await amy.ask('social/setPrivacy', { visibility: 'private' })) === JSON.stringify({ visibility: 'private', comments: 'followers', compare: 'everyone', messages: 'following' }) && (await amy.fails('invalid', 'social/setPrivacy', { comments: 'x' })) && (await (await as()).fails('signed-out', 'social/setPrivacy', {})))
ok('signed out there is nobody to change', await (await as()).fails('signed-out', 'social/signIn', { handle: 'zz', name: 'Z' }))

const second = await as()
await enter(second, to)
const all = await amy.ask('more/account/sessions'), cookie = amy.cookie().split('=')[1]
ok('devices, without what they are kept by', all.length >= 2 && all.filter((s) => s.here).length === 1 && all.every((s) => /^[0-9a-f]{16}$/.test(s.id)) && !JSON.stringify(all).includes(cookie.slice(0, 12)))
ok("somebody else's device can't be ended", await bob.fails('not-found', 'more/account/endSession', all[0].id))
await amy.ask('more/account/endSession', 'others')
ok('all others signed out', (await second.ask('social/me')) === null && (await amy.ask('social/me')).handle === handle)

const next = mail('new')
const ofN = await amy.ask('more/account/sendCode', next, 'email')
const change = await codeFor(amy, next)
ok('a code for a new address signs nobody in, and is of use to nobody else', (await (await as()).fails('invalid', 'more/account/enterCode', next, change, 'sign-in', ofN)) && (await bob.fails('invalid', 'more/account/enterCode', next, change, 'email', ofN)))
await amy.ask('more/account/enterCode', next, change, 'email', ofN)
ok('the address is changed', (await amy.ask('more/account/state')).email === next)
const ofB = await bob.ask('more/account/sendCode', next, 'email')
ok("another account's address is refused, once it is proven", await bob.fails('taken', 'more/account/enterCode', next, await codeFor(bob, next), 'email', ofB))

const jpeg = new Uint8Array(3000); jpeg.set([0xff, 0xd8, 0xff, 0xe0])
const file = await amy.put(jpeg), out = await amy.ask('more/account/takeOut')
ok('everything to take along', out.account[0].handle === handle && out.files[0].address === `/media/${file.$blob}` && Array.isArray(out.laps) && out.sessions.length === 1 && !JSON.stringify(out).includes('public_key'))
ok('signed out there is nothing to take or close', (await (await as()).fails('signed-out', 'more/account/takeOut')) && (await (await as()).fails('signed-out', 'more/account/close', handle, true)))
const like = await sampleDrive(), k = like.lapTimeS
const paced = (l, t) => { const f = t / l.t.at(-1), speed = l.speed.map((v) => v / f); return { ...l, t: l.t.map((x, i) => (i === l.t.length - 1 ? t : Math.round(x * f * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) } }
const drive = (who, t) => who.ask('social/share', { track: { name: `Account ${salt}` }, lapTimeS: t, trace: paced(like.trace, t), telemetry: paced(like.trace, t), vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
// What others see counted, before this person came and after they left; bob's answer goes with the comment it answers.
// On a lap of bob's own: the first of the feed may be another try's, and gone in the middle.
const lap = (await drive(bob, k * 1.2)).id, counted = async () => { const p = await bob.ask('social/post', lap); return [p.likeCount, p.commentCount] }
const was = await counted(), word = await amy.ask('social/comment', lap, 'Quick')
await amy.ask('social/like', lap, true)
await bob.ask('social/comment', lap, 'Is it?', undefined, undefined, word.id)
const between = await counted()
// A record of bob's that amy beat, on a track of this run: with her gone nobody has.
const held = await drive(bob, k)
await new Promise((r) => setTimeout(r, 5))
const quick = await drive(amy, k - 1), beaten = async () => (await bob.ask('more/account/takeOut')).activity.filter((n) => n.kind === 'beaten').map((n) => n.data.by)
ok('a record is beaten, and told', (await beaten()).includes(quick.id))
ok('her lap is taken out whole', (await amy.ask('more/account/takeOut')).laps.some((l) => l.id === quick.id && l.telemetry?.t.length === like.trace.t.length && l.trace.t))
ok('closing needs the handle', await amy.fails('invalid', 'more/account/close', 'somebody', true))
await amy.ask('more/account/close', `@${handle}`, true)
ok('closed: signed out, file gone, handle free', (await amy.ask('social/me')) === null && (await amy.go(`/media/${file.$blob}`)).status === 404 && !(await bob.raw('social/updateMe', { handle, name: 'B' })).error)
ok("others' laps count right again", between[0] === was[0] + 1 && between[1] === was[1] + 2 && JSON.stringify(await counted()) === JSON.stringify(was))
ok('nobody beat it any more', !(await beaten()).length && (await bob.ask('social/post', held.id)).honour.stands && (await bob.fails('not-found', 'social/post', quick.id)))
const again = await as()
ok('the same address begins anew', (await enter(again, next)).fresh)
const before = again.cookie(), gone = await again.go('/api/social/signOut', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
ok('signing out ends the session, not only the cookie', /Max-Age=0/.test(gone.headers.get('set-cookie')) && (await (await fetch(`${BASE}/api/social/me`, { method: 'POST', headers: { Origin: BASE, Cookie: before, 'Content-Type': 'application/json' }, body: '{}' })).json()).value === null)
done()
