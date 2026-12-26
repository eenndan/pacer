// Codes nobody asked for (SRV-98): a stranger can use up no more than a share of an address's mails, and nothing of what a browser has that was in the account before. And a new device is told of by mail.
import { BASE, as, done, ok } from '../client.mjs'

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
const mean = await from(2), flood = []
for (let i = 0; i < 10; i++) flood.push(!(await mean.once(`${A}sendCode`, to)).error)
const phone = await from(3)
ok('a stranger who asks as often as they like: the owner has a code all the same, on a device that was never here', flood.filter(Boolean).length === 3 && !(await phone.once(`${A}sendCode`, to)).error)
const eight = await many(mean, to), beside = await many(await from(2), to)
ok('in a day one network has eight mails sent there, whichever address of it asks', eight + beside === 8 - 3 && (await many(await from(4), to, 3)) === 3)

// ---- and one with many
let more = 0
for (let n = 10; n < 16; n++) more += await many(await from(n), to, 9)
const late = await from(20)
ok(`strangers have twenty a day among them all, however many they are (${more} more)`, (await late.once(`${A}sendCode`, to)).error?.code === 'unavailable' && (await many(await from(21), to, 3)) === 0)
const back = await enter(home, to)
ok('the browser that was in the account before gets its code then, and gets in', back.fresh === false && (await home.ask('social/me')).handle === `str_${run}`)
await db(`UPDATE sessions SET made_at = made_at - 660000 WHERE user_id = (SELECT id FROM users WHERE email = '${to}')`)
ok('so does who is signed in and shows once more that it is them', (await enter(home, to)).fresh === false && (await home.ask(`${A}state`)).proven)
ok('it has an end too', (await many(home, to, 24)) < 20)
const other = `other_${run}@example.test`
ok('and is nothing of the sort for another address', (await many(home, other, 12)) === 8)
ok('what is answered says nothing of whether there is an account', JSON.stringify((await late.once(`${A}sendCode`, to)).error) === JSON.stringify(await (async () => { for (let n = 30; n < 34; n++) await many(await from(n), other, 9); return (await late.once(`${A}sendCode`, other)).error })()))
await db(`DELETE FROM limits WHERE key LIKE 'code-%'`)

// ---- a device that was never here
const about = async () => (await mails(home, to)).filter((m) => m.subject === 'A new device signed in to Pacer'), until = async (n) => { for (let i = 0; i < 40 && (await about()).length < n; i++) await new Promise((r) => setTimeout(r, 50)); await new Promise((r) => setTimeout(r, 150)); return (await about()).length }
ok('the first device, and one that was here before, are told of to nobody', (await until(1)) === 0)
await enter(phone, to)
const told = (await until(1)) === 1 && (await about())[0]
ok('a new one is, without a link to press or an address on the net', told && / signed in to your account on 20\d\d-\d\d-\d\d at \d\d:\d\d UTC/.test(told.text) && !/https?:|\d+\.\d+\.\d+\.\d+/.test(told.text))
await phone.ask('social/signOut'); await enter(phone, to)
ok('and once', (await until(2)) === 1)
const planted = await as(`plant_${run}`, `pacer_known=${'x'.repeat(43)}`)
ok('a secret nobody here gave out is not taken on', !(await db(`SELECT hash FROM known WHERE hash = '${[...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('x'.repeat(43))))].map((b) => b.toString(16).padStart(2, '0')).join('')}'`)).length && !!planted)
const known = async () => (await db(`SELECT COUNT(*) FROM known k JOIN users u ON u.id = k.user_id WHERE u.email = '${to}'`))[0][0], had = await known()
await home.ask(`${A}endSession`, (await home.ask(`${A}sessions`)).find((s) => !s.here).id)
ok('a device signed out from afar is a stranger from then on, this one is not', had === 2 && (await known()) === 1 && await phone.ask('social/me') === null)
await enter(phone, to); await home.ask(`${A}endSession`, 'others')
ok('so with all others at once', (await known()) === 1 && (await until(2)) === 2)

// ---- everything in one file is not for whoever sits down there
await db(`UPDATE sessions SET made_at = made_at - 660000 WHERE user_id = (SELECT id FROM users WHERE email = '${to}')`)
const shut = await home.fails('forbidden', `${A}takeOut`)
await enter(home, to)
const out = await home.ask(`${A}takeOut`)
ok('taking everything out asks who one is, as closing does', shut && out.account[0].email === to && out.browsers.length === 1)
await home.ask(`${A}close`, `str_${run}`)
ok('of a closed account no browser is known', (await db(`SELECT COUNT(*) FROM known k LEFT JOIN users u ON u.id = k.user_id WHERE u.id IS NULL`))[0][0] === 0)
done()
