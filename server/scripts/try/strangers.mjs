// Codes nobody asked for (SRV-98): a stranger can use up no more than a share of an address's mails, and nothing of what a browser has that was in the account before. And a new device is told of by mail.
import { BASE, as, done, ok, unbroken } from '../client.mjs'

const run = Date.now().toString(36), at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(`${sql}: ${a.errors[0].message}`); return a.result[0].results.rows }
const A = 'more/account/', part = () => Math.floor(Math.random() * 256), net = `${100 + (part() % 100)}.${part()}`, from = (n, last = part()) => as(undefined, '', `${net}.${n}.${last}`)
const mails = async (w, to) => (await w.ask(`${A}outbox`, to)), code = async (w, to) => /\d{6}/.exec((await mails(w, to)).find((m) => /^\d{6} /.test(m.subject)).subject)[0]
const enter = async (w, to) => { const of = await w.ask(`${A}sendCode`, to); return w.ask(`${A}enterCode`, to, await code(w, to), 'sign-in', of) }
/** As many codes as this one gets, asked for without end; those that lie there are let grow old first, as they would. */
const many = async (w, to, n = 14) => { let got = 0; for (let i = 0; i < n; i++) { await db(`UPDATE codes SET ends_at = 1 WHERE email = '${to}'`); await db(`DELETE FROM limits WHERE key LIKE 'code-from|%'`); if (!(await w.once(`${A}sendCode`, to)).error) got++ } return got }

const to = `strangers_${run}@example.test`, home = await from(1)
await enter(home, to)
await home.ask('social/signIn', { handle: `str_${run}`, name: 'Owner' })
await home.ask('social/signOut')

// ---- a stranger on one line
await unbroken(864e5, 150)
const mean = await from(2), flood = []
for (let i = 0; i < 10; i++) flood.push(!(await mean.once(`${A}sendCode`, to)).error)
const phone = await from(3)
ok('a stranger who asks as often as they like: the owner has a code all the same, on a device that was never here', flood.filter(Boolean).length === 3 && !(await phone.once(`${A}sendCode`, to)).error)
const eight = await many(mean, to), beside = await many(await from(2), to)
ok('in a day one network has eight mails sent there, whichever address of it asks', eight + beside === 8 - 3 && (await many(await from(4), to, 3)) === 3)

// ---- and one with many
await unbroken(864e5, 90)
const sizes = async (t) => Object.fromEntries((await db(`SELECT LENGTH(subject), COUNT(*) FROM outbox WHERE to_email = '${t}' AND subject LIKE '% is your Pacer code' GROUP BY 1`)).map(([k, n]) => [k - ' is your Pacer code'.length, n]))
const S = `strangers2_${run}@example.test`
let more = 0
for (let n = 10; n < 22; n++) more += await many(await from(n), S, 9)
const had = await sizes(S)
ok(`strangers have sixty a day among them all, however many they are, and only twenty that could be guessed (${JSON.stringify(had)})`, more === 60 && had[6] === 20 && had[14] === 40)
// The owner, on a device that was never here, after three networks used up their shares.
await db(`DELETE FROM limits WHERE key LIKE 'code-%'`)
for (let n = 22; n < 25; n++) await many(await from(n), to, 9)
const late = await from(26), long = await late.ask(`${A}sendCode`, to), its = (await mails(late, to))[0]
ok('the owner on a new device gets a code then too: one of twelve digits', /^long-/.test(long) && /^\d{4} \d{4} \d{4} is your Pacer code$/.test(its.subject) && await late.fails('invalid', `${A}enterCode`, to, its.subject.replace(/\D/g, '').slice(0, 6), 'sign-in', long) && (await late.ask(`${A}enterCode`, to, its.subject.slice(0, 14), 'sign-in', long)).fresh === false)
const back = await enter(home, to)
ok('the browser that was in the account before has its own share, and gets in', back.fresh === false && (await home.ask('social/me')).handle === `str_${run}`)
await db(`UPDATE sessions SET made_at = made_at - 660000 WHERE user_id = (SELECT id FROM users WHERE email = '${to}')`)
ok('so does who is signed in and shows once more that it is them', (await enter(home, to)).fresh === false && (await home.ask(`${A}state`)).proven)
const other = `other_${run}@example.test`
ok('it is nothing of the sort for another address', (await many(home, other, 12)) === 8)

// ---- a stolen session, or an open computer: a secret made up anew for each question is none
await db(`DELETE FROM limits WHERE key LIKE 'code-%'`); await db(`UPDATE codes SET ends_at = 1 WHERE email = '${to}'`)
const forged = await Promise.all(Array.from({ length: 24 }, () => home.go(`/api/${A}sendCode`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `${home.cookie()}; pacer_known=${crypto.randomUUID()}` }, body: JSON.stringify({ 0: to }) })))
ok('with a session and made-up browsers there are no more codes than with one', forged.filter((r) => r.status === 200).length === 3)

// ---- somebody on the same line who enters junk
await unbroken(36e5, 20)
const [junk, near] = [await from(40, 7), await from(40, 7)], good = await near.ask(`${A}sendCode`, to), right = (await mails(near, to))[0].subject.slice(0, 6)
for (let i = 0; i < 13; i++) await Promise.all(Array.from({ length: 10 }, () => junk.once(`${A}enterCode`, to, '123456', 'sign-in', 'x')))
ok('they are held off, and keep nobody beside them from entering a code', (await junk.once(`${A}enterCode`, to, '123456', 'sign-in', 'x')).error?.code === 'unavailable' && !(await near.once(`${A}enterCode`, to, right, 'sign-in', good)).error)
await db(`DELETE FROM limits WHERE key LIKE 'code-%'`)

// ---- a device that was never here
await db(`DELETE FROM outbox WHERE to_email = '${to}'`)
const about = async () => (await mails(home, to)).filter((m) => m.subject === 'A new device signed in to Pacer'), until = async (n) => { for (let i = 0; i < 40 && (await about()).length < n; i++) await new Promise((r) => setTimeout(r, 50)); await new Promise((r) => setTimeout(r, 150)); return (await about()).length }
await home.ask('social/signOut'); await enter(home, to); await home.ask(`${A}endSession`, 'others')
ok('one that was here before is told of to nobody', (await until(1)) === 0)
await enter(phone, to)
const told = (await until(1)) === 1 && (await about())[0]
ok('a new one is, without a link to press or an address on the net', told && / signed in to your account on 20\d\d-\d\d-\d\d at \d\d:\d\d UTC/.test(told.text) && !/https?:|\d+\.\d+\.\d+\.\d+/.test(told.text))
await phone.ask('social/signOut'); await enter(phone, to)
ok('and once', (await until(2)) === 1)
// Two people at one computer: what the first copied of it is worth nothing once the second signed in, and the first is still known there.
const club = await from(50), mal = `mal_${run}@example.test`, set = async (w, m) => { const of = await w.ask(`${A}sendCode`, m), r = await w.go(`/api/${A}enterCode`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: m, 1: await code(w, m), 2: 'sign-in', 3: of }) }); return /pacer_known=([\w-]+)/.exec(r.headers.get('set-cookie'))[1] }, rowsOf = async (t) => (await db(`SELECT u.email FROM known k JOIN users u ON u.id = k.user_id WHERE k.hash = '${[...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('')}' ORDER BY 1`)).join()
const copied = await set(club, mal), after = await set(club, to)
ok('a secret copied at a shared computer is worth nothing after the next one signed in there', copied !== after && (await rowsOf(copied)) === '' && (await rowsOf(after)) === [mal, to].sort().join())
await db(`DELETE FROM limits WHERE key LIKE 'code-%'`)
await unbroken(864e5, 30)
let took = 0
for (let i = 0; i < 8; i++) { await db(`UPDATE codes SET ends_at = 1 WHERE email = '${to}'`); for (let k = 0; k < 3; k++) if (!(await club.once(`${A}sendCode`, to)).error) took++; await db(`DELETE FROM limits WHERE key LIKE 'code-from|%'`); await db(`UPDATE codes SET ends_at = 1 WHERE email = '${mal}'`); if (i < 7) await enter(club, mal) }
ok('who signs in there again and again has no more of the other one’s codes for it, and the owner has theirs at home', took === 8 && !(await home.once(`${A}sendCode`, to)).error)
await db(`DELETE FROM limits WHERE key LIKE 'code-%'`)
await home.ask(`${A}endSession`, 'others'); await enter(phone, to)
const known = async () => (await db(`SELECT COUNT(*) FROM known k JOIN users u ON u.id = k.user_id WHERE u.email = '${to}'`))[0][0], there = await known()
await home.ask(`${A}endSession`, (await home.ask(`${A}sessions`)).find((s) => !s.here).id)
ok('a device signed out from afar is a stranger from then on, this one is not', there === 2 && (await known()) === 1 && await phone.ask('social/me') === null)
await enter(phone, to); await home.ask(`${A}endSession`, 'others')
ok('so with all others at once, and it is said how many there are', (await known()) === 1 && (await home.ask(`${A}state`)).others === 0)

// ---- everything in one file is not for whoever sits down there
await db(`UPDATE sessions SET made_at = made_at - 660000 WHERE user_id = (SELECT id FROM users WHERE email = '${to}')`)
const shut = await home.fails('forbidden', `${A}takeOut`)
await enter(home, to)
const out = await home.ask(`${A}takeOut`)
ok('taking everything out asks who one is, as closing does', shut && out.account[0].email === to && out.browsers.length === 1)
await home.ask(`${A}close`, `str_${run}`, true)
ok('of a closed account no browser is known', (await db(`SELECT COUNT(*) FROM known k LEFT JOIN users u ON u.id = k.user_id WHERE u.id IS NULL`))[0][0] === 0)
done()
