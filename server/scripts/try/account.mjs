// Accounts (SRV-2): codes, sessions, profile, privacy, take out, close. Passkeys need a browser: web/scripts/online/signin.mjs.
import { BASE, as, done, ok } from '../client.mjs'
const salt = Math.random().toString(36).slice(2, 9), mail = (n) => `account_${n}_${salt}@example.test`
const codeFor = async (who, to) => /\d{6}/.exec((await who.ask('more/account/outbox', to))[0].subject)[0]
const other = (code) => String((+code + 1) % 1e6).padStart(6, '0')
const enter = async (who, to) => { await who.ask('more/account/sendCode', to); return who.ask('more/account/enterCode', to, await codeFor(who, to)) }

const amy = await as(), to = mail('amy')
const first = await enter(amy, to.toUpperCase()), state = await amy.ask('more/account/state')
ok('a new address makes an account that has no name yet', first.fresh && state.fresh && state.email === to && state.proven && /^driver_/.test(state.me.handle))
ok('the answer to a code is the same for an address that is known and one that is not', JSON.stringify(await (await as()).raw('more/account/sendCode', to)) === JSON.stringify(await (await as()).raw('more/account/sendCode', mail('nobody'))))
const handle = `account_${salt}`, me = await amy.ask('social/signIn', { handle: ` @${handle.toUpperCase()} `, name: 'Amy\u202e  A', avatarSeed: 7 })
ok('name and handle as the page keeps them', me.handle === handle && !me.name.includes('\u202e') && !(await amy.ask('more/account/state')).fresh)
ok('a known address comes back as itself', await (async () => { const b = await as(); const r = await enter(b, to); return !r.fresh && (await b.ask('social/me')).id === me.id })())

const eve = await as(), at = mail('eve')
await eve.ask('more/account/sendCode', at)
const right = await codeFor(eve, at)
for (let i = 0; i < 5; i++) await eve.raw('more/account/enterCode', at, other(right))
ok('after five wrong tries the right code is dead too', await eve.fails('invalid', 'more/account/enterCode', at, right))
await eve.ask('more/account/sendCode', at)
const old = await codeFor(eve, at)
await eve.ask('more/account/sendCode', at)
const now = await codeFor(eve, at)
ok('one code is alive at a time', old === now || (await eve.fails('invalid', 'more/account/enterCode', at, old)))
const eves = await Promise.all([1, 2, 3].map(async () => { const w = await as(); return (await w.raw('more/account/enterCode', at, now)).error ? 0 : 1 }))
ok('a code works once, for three at once too', eves.reduce((a, b) => a + b) === 1)
ok('hostile arguments', (await Promise.all([['more/account/sendCode', 'a@b.cc\r\nBcc: x@y.zz'], ['more/account/sendCode', { a: 1 }], ['more/account/sendCode', to, 'staff'], ['more/account/enterCode', to, ['1']], ['more/account/enterPasskey', { id: '../x' }], ['more/account/enterPasskey', null]].map(([p, ...a]) => eve.fails('invalid', p, ...a)))).every(Boolean))
const flood = mail('flood'), sent = []
for (let i = 0; i < 8; i++) sent.push(!(await eve.once('more/account/sendCode', flood)).error)
ok('an address gets only so many mails', sent.filter(Boolean).length <= 6 && !sent.at(-1))

const bob = await as(`account_b${salt}`)
ok("another's handle is taken, and so is a reserved one", (await bob.fails('taken', 'social/updateMe', { handle, name: 'B' })) && (await bob.fails('taken', 'social/updateMe', { handle: 'support', name: 'B' })))
ok('a profile refuses what it does not know', (await bob.fails('invalid', 'social/updateMe', { handle: `account_b${salt}`, name: 'B', staff: 1 })) && (await bob.fails('invalid', 'social/updateMe', { handle: 'x', name: 'B' })) && (await bob.fails('not-found', 'social/updateMe', { handle: `account_b${salt}`, name: 'B', homeTrackId: 'nowhere' })))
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
await amy.ask('more/account/sendCode', next, 'email')
const change = await codeFor(amy, next)
ok('a code for a new address signs nobody in, and is of use to nobody else', (await (await as()).fails('invalid', 'more/account/enterCode', next, change)) && (await bob.fails('invalid', 'more/account/enterCode', next, change, 'email')))
await amy.ask('more/account/enterCode', next, change, 'email')
ok('the address is changed', (await amy.ask('more/account/state')).email === next)
await bob.ask('more/account/sendCode', next, 'email')
ok("another account's address is refused, once it is proven", await bob.fails('taken', 'more/account/enterCode', next, await codeFor(bob, next), 'email'))

const jpeg = new Uint8Array(3000); jpeg.set([0xff, 0xd8, 0xff, 0xe0])
const file = await amy.put(jpeg), out = await amy.ask('more/account/takeOut')
ok('everything to take along', out.account[0].handle === handle && out.files[0].address === `/media/${file.$blob}` && Array.isArray(out.laps) && out.sessions.length === 1 && !JSON.stringify(out).includes('public_key'))
ok('signed out there is nothing to take or close', (await (await as()).fails('signed-out', 'more/account/takeOut')) && (await (await as()).fails('signed-out', 'more/account/close', handle)))
// What others see counted, before this person came and after they left; bob's answer goes with the comment it answers.
const lap = (await bob.ask('social/feed')).items[0].id, counted = async () => { const p = await bob.ask('social/post', lap); return [p.likeCount, p.commentCount] }
const was = await counted(), word = await amy.ask('social/comment', lap, 'Quick')
await amy.ask('social/like', lap, true)
await bob.ask('social/comment', lap, 'Is it?', undefined, undefined, word.id)
const between = await counted()
// A record of bob's that amy beat, on a track of this run: with her gone nobody has.
const like = (await bob.ask('social/feed')).items.find((p) => !p.trace.logger), k = like.lapTimeS
const paced = (l, t) => { const f = t / l.t.at(-1), speed = l.speed.map((v) => v / f); return { ...l, t: l.t.map((x, i) => (i === l.t.length - 1 ? t : Math.round(x * f * 1000) / 1000)), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) } }
const drive = (who, t) => who.ask('social/share', { track: { name: `Account ${salt}` }, lapTimeS: t, trace: paced(like.trace, t), telemetry: paced(like.trace, t), vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
const held = await drive(bob, k)
await new Promise((r) => setTimeout(r, 5))
const quick = await drive(amy, k - 1), beaten = async () => (await bob.ask('more/account/takeOut')).activity.filter((n) => n.kind === 'beaten').map((n) => n.data.by)
ok('a record is beaten, and told', (await beaten()).includes(quick.id))
ok('her lap is taken out whole', (await amy.ask('more/account/takeOut')).laps.some((l) => l.id === quick.id && l.telemetry?.t.length === like.trace.t.length && l.trace.t))
ok('closing needs the handle', await amy.fails('invalid', 'more/account/close', 'somebody'))
await amy.ask('more/account/close', `@${handle}`)
ok('closed: signed out, file gone, handle free', (await amy.ask('social/me')) === null && (await amy.go(`/media/${file.$blob}`)).status === 404 && !(await bob.raw('social/updateMe', { handle, name: 'B' })).error)
ok("others' laps count right again", between[0] === was[0] + 1 && between[1] === was[1] + 2 && JSON.stringify(await counted()) === JSON.stringify(was))
ok('nobody beat it any more', !(await beaten()).length && (await bob.ask('social/post', held.id)).honour.stands && (await bob.fails('not-found', 'social/post', quick.id)))
const again = await as()
ok('the same address begins anew', (await enter(again, next)).fresh)
const before = again.cookie(), gone = await again.go('/api/social/signOut', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
ok('signing out ends the session, not only the cookie', /Max-Age=0/.test(gone.headers.get('set-cookie')) && (await (await fetch(`${BASE}/api/social/me`, { method: 'POST', headers: { Origin: BASE, Cookie: before, 'Content-Type': 'application/json' }, body: '{}' })).json()).value === null)
done()
