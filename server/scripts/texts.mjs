// `node scripts/texts.mjs`: the owner's texts and the least age in signing in (SRV-22), on a server of its own that has them set; then with another version, then with
// none. `--walk <folder>`: the same with real clicks as well, by passkey too, with pictures (needs Chrome and web/node_modules).
import { request } from 'node:http'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { RELEASE, own } from './own.mjs'
import { databaseAt, open } from './state.mjs'

const { port, state, start, log, end } = await own(), SET = { ...RELEASE, STAGE: 'local' }, NONE = { STAGE: 'local' }
process.env.PACER_SERVER = `http://127.0.0.1:${port}`
const { as, asNobody, done, ok } = await import('./client.mjs'), db = open(databaseAt(state)), one = (q, ...a) => db.prepare(q).get(...a)
const code = async (w, to) => /\d{6}/.exec((await w.ask('more/account/outbox', to)).find((m) => /^\d{6} /.test(m.subject)).subject)[0]
// One address is mailed more often here than the server lets anybody (src/limit.ts): the count begins anew.
const enter = async (w, to) => { db.exec('DELETE FROM limits'); const of = await w.ask('more/account/sendCode', to); return w.ask('more/account/enterCode', to, await code(w, to), 'sign-in', of) }
/** What the live line answers: 101 is open. */
const line = (who) => new Promise((yes, no) => { const r = request(`${process.env.PACER_SERVER}/api/live`, { headers: { Origin: process.env.PACER_SERVER, Cookie: who.cookie(), Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', 'Sec-WebSocket-Version': '13' } }, (a) => { a.resume(); yes(a.statusCode) }); r.on('upgrade', (a, s) => { s.destroy(); yes(a.statusCode) }); r.on('error', no); r.end() })
const mail = (n) => `${n}@example.test`, folder = process.argv.includes('--walk') ? process.argv[process.argv.indexOf('--walk') + 1] : null
let walk = null
try {
  await start(SET)
  // Said before anybody gives an address (SRV-101): a child gave theirs, and was told of the age after that.
  ok('where the texts are and from what age is told to anybody', JSON.stringify((await (await as()).ask('more/account/state')).rules) === JSON.stringify({ terms: SET.TERMS_URL, privacy: SET.PRIVACY_URL, age: 16 }))
  const amy = await as(), asked = await enter(amy, mail('amy'))
  ok('a new address is shown both texts, the version and the age', JSON.stringify(asked.texts) === JSON.stringify({ terms: SET.TERMS_URL, privacy: SET.PRIVACY_URL, version: 'v1', age: 16 }))
  ok('and nothing is made or opened before', one('SELECT COUNT(*) AS n FROM users').n === 0 && one('SELECT COUNT(*) AS n FROM sessions').n === 0 && !amy.cookie())
  const no = (...a) => amy.fails('invalid', 'more/account/accept', ...a), t = asked.ticket
  ok('refused without the age, with another, with another version, with a made-up ticket', (await no(t, 'v1')) && (await no(t, 'v1', 15)) && (await no(t, 'v1', true)) && (await no(t, 'v0', 16)) && (await no('x'.repeat(43), 'v1', 16)) && (await no(null, 'v1', 16)) && (await no([t], 'v1', 16)) && one('SELECT COUNT(*) AS n FROM users').n === 0)
  ok('the ticket is kept as a hash', !JSON.stringify(db.prepare('SELECT * FROM codes').all()).includes(t))
  const twice = await Promise.all([amy, await as()].map((w) => w.raw('more/account/accept', t, 'v1', 16)))
  ok('accepted, the account is there; a ticket is good once, for two at once too', twice.filter((r) => !r.error).length === 1 && twice.find((r) => !r.error).value.fresh === true && one('SELECT COUNT(*) AS n FROM users').n === 1)
  const kept = one('SELECT * FROM users WHERE email = ?', mail('amy'))
  ok('when, which version and which age is kept', Math.abs(Date.now() - kept.texts_at) < 6e4 && kept.texts_version === 'v1' && kept.texts_age === 16)
  const b = await as()
  ok('signing in again asks nothing', (await enter(b, mail('amy'))).fresh === true && !!b.cookie())
  const out = (await b.ask('more/account/takeOut')).account[0]
  ok('it is in what is taken out', out.texts_at === kept.texts_at && out.texts_version === 'v1' && out.texts_age === 16)
  const of = await b.ask('more/account/sendCode', mail('amy2'), 'email')
  ok('a new address asks nothing', JSON.stringify(await b.ask('more/account/enterCode', mail('amy2'), await code(b, mail('amy2')), 'email', of)) === '{"fresh":false}' && one('SELECT texts_at AS at FROM users').at === kept.texts_at)
  const zed = await as(), long = await enter(zed, mail('zed'))
  db.prepare('UPDATE codes SET made_at = made_at - 1200000 WHERE email = ?').run(mail('zed'))
  ok('who reads for twenty minutes and says no leaves no address behind', await zed.fails('invalid', 'more/account/refuse', long.ticket) && one('SELECT COUNT(*) AS n FROM codes WHERE email = ?', mail('zed')).n === 0)
  const bob = await as()
  for (let i = 0; i < 3; i++) await enter(bob, mail('bob'))
  ok('tickets do not count as codes on their way', !(await bob.raw('more/account/sendCode', mail('bob'))).error)
  if (folder) walk = await walker(folder)
  await walk?.first()

  await start({ ...SET, TEXTS_VERSION: 'v2' })
  ok('who is signed in stays so with another version', (await b.ask('social/me')).id === kept.id)
  const A_ = 'more/account/', says = async (w) => (await w.go('/api/social/me', { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } })).headers.get('x-texts')
  ok('and hears with each answer that there is another wording, nobody else does', await says(b) === '1' && await says(await as()) === null && (await b.ask(`${A_}texts`)).version === 'v2' && await (await as()).ask(`${A_}texts`) === null)
  ok('it is not accepted with another version or age, nor by nobody', await b.fails('invalid', `${A_}agree`, 'v1', 16) && await b.fails('invalid', `${A_}agree`, 'v2', 15) && await (await as()).fails('signed-out', `${A_}agree`, 'v2', 16) && one('SELECT texts_version AS v FROM users WHERE id = ?', kept.id).v === 'v1')
  await b.ask(`${A_}agree`, 'v2', 16)
  ok('accepted: when and which is kept, and nothing is said of it any more', one('SELECT texts_version AS v FROM users WHERE id = ?', kept.id).v === 'v2' && one('SELECT texts_at AS at FROM users WHERE id = ?', kept.id).at > kept.texts_at && await says(b) === null && await b.ask(`${A_}texts`) === null && !(await enter(await as(), mail('amy2'))).texts)
  db.prepare("UPDATE users SET texts_version = 'v1' WHERE id = ?").run(kept.id)
  const d = await as(), again = await enter(d, mail('amy2'))
  ok('another version is asked for as one signs in', again.texts?.version === 'v2' && (await d.ask('social/me')) === null)
  await d.ask('more/account/accept', again.ticket, 'v2', 16)
  ok('and then no more', (await d.ask('social/me')).id === kept.id && one('SELECT texts_version AS v FROM users WHERE id = ?', kept.id).v === 'v2' && !(await enter(await as(), mail('amy2'))).texts)

  // ---- not accepted
  db.prepare("UPDATE users SET texts_version = 'v1' WHERE id = ?").run(kept.id)
  const { ticket: new1 } = await enter(await as(), mail('new')), A = 'more/account/'
  ok('without an account there is nothing to refuse', await d.fails('invalid', `${A}refuse`, new1) && await d.fails('invalid', `${A}refuse`, 'x'.repeat(43)) && one('SELECT COUNT(*) AS n FROM users WHERE email = ?', mail('new')).n === 0)
  const f = await as(), had = await enter(f, mail('amy2'))
  await f.ask(`${A}refuse`, had.ticket)
  const s = await f.ask(`${A}state`)
  ok('refused: signed in as nobody, and told what may be done', had.known && s.me === null && s.refused === true && s.shut.id === kept.id && (await f.ask('social/me')) === null && one('SELECT texts_version AS v FROM users WHERE id = ?', kept.id).v === 'v1')
  ok('the ticket is used up', await f.fails('invalid', `${A}refuse`, had.ticket) && await f.fails('invalid', `${A}accept`, had.ticket, 'v2', 16))
  const { odd, of: every } = await asNobody(f, s.shut.handle)
  ok(`every other question (${every}) is answered as to somebody signed out`, !odd.length)
  ok('no file either', (await f.go('/api/blob', { method: 'PUT', body: new Uint8Array(20) })).status !== 200)
  ok('nor the live line, where a whole session has it', await line(f) === 401 && await line(d) === 101)
  ok('everything may be taken out', (await f.ask(`${A}takeOut`)).account[0].id === kept.id)
  ok('others of theirs are not touched by it', (await d.ask('social/me')).id === kept.id)
  const of3 = await d.ask(`${A}sendCode`, mail('amy2')), again2 = await d.ask(`${A}enterCode`, mail('amy2'), await code(d, mail('amy2')), 'sign-in', of3)
  ok('who is signed in and shows it once more is not asked in the middle of it', !again2.texts && (await d.ask('social/me')).id === kept.id)
  const left = (await enter(await as(), mail('amy2'))).ticket
  await d.ask(`${A}endSession`, 'others')
  ok('once every other device is signed out, a ticket from before opens nothing', await (await as()).fails('invalid', `${A}accept`, left, 'v2', 16) && await (await as()).fails('invalid', `${A}refuse`, left) && !(await f.ask(`${A}state`)).shut)
  await f.ask(`${A}refuse`, (await enter(f, mail('amy2'))).ticket)
  const until = () => one('SELECT ends_at AS at FROM sessions WHERE narrow = 1').at
  db.prepare('UPDATE sessions SET used_at = used_at - 7200000 WHERE narrow = 1').run()
  const ends = until()
  for (let i = 0; i < 3; i++) await f.ask(`${A}state`)
  ok('nothing that is asked makes it last longer', until() === ends && ends < Date.now() + 6e5)
  const old = (await enter(await as(), mail('amy2'))).ticket
  db.prepare("UPDATE codes SET made_at = made_at - 660000 WHERE purpose = 'texts'").run()
  ok('a ticket left lying for ten minutes opens nothing', await (await as()).fails('invalid', `${A}refuse`, old))
  db.prepare('UPDATE sessions SET made_at = made_at - 660000 WHERE narrow = 1').run()
  ok('and ten minutes later it is over', !(await f.ask(`${A}state`)).shut && await f.fails('signed-out', `${A}takeOut`) && await f.fails('signed-out', `${A}close`, s.shut.handle, true))
  const g = await as()
  await g.ask(`${A}refuse`, (await enter(g, mail('amy2'))).ticket)
  await g.ask('social/signOut')
  const back = await enter(g, mail('amy2'))
  await g.ask(`${A}accept`, back.ticket, 'v2', 16)
  ok('one may think again, and accept', (await g.ask('social/me')).id === kept.id)

  db.prepare("UPDATE users SET banned_at = 1, texts_version = 'v1' WHERE id = ?").run(kept.id)
  ok('whom staff shut out is not asked: they may still take everything out', !(await enter(await as(), mail('amy2'))).texts)
  db.prepare("UPDATE users SET banned_at = NULL WHERE id = ?").run(kept.id)
  const z = await as()
  await z.ask(`${A}refuse`, (await enter(z, mail('amy2'))).ticket)
  await z.ask(`${A}close`, s.shut.handle, true)
  ok('and the account closed', one('SELECT COUNT(*) AS n FROM users WHERE id = ?', kept.id).n === 0 && !(await z.ask(`${A}state`)).shut)
  await walk?.second()

  await start(NONE)
  const eve = await as(), plain = await enter(eve, mail('eve'))
  ok('nothing set: nothing asked, nothing kept', JSON.stringify(plain) === '{"fresh":true}' && one('SELECT texts_at AS at FROM users WHERE email = ?', mail('eve')).at === null && await eve.fails('invalid', 'more/account/accept', t, 'v1', 16))
} catch (e) { await walk?.shot('failed'); ok(String(e.stack).split('\n').slice(0, 5).join(' '), false); console.log(log().slice(-1000)) } finally {
  db.close()
  await walk?.close()
  await end()
}
done()

async function walker(to) {
  const { chromium } = createRequire(new URL('../../web/package.json', import.meta.url))('playwright'), browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } }), errors = [], cdp = await page.context().newCDPSession(page)
  page.setDefaultTimeout(20_000)
  page.on('pageerror', (e) => errors.push(String(e)))
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })
  const button = (name) => page.getByRole('button', { name, exact: true }), tick = page.getByRole('checkbox')
  const both = async (name) => { for (const [w, h] of [[390, 844], [1440, 900]]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(450); await page.screenshot({ path: join(to, `${name}-${w}.png`) }) } await page.setViewportSize({ width: 390, height: 844 }) }
  const first = async () => {
    await page.goto(`http://localhost:${port}/#/me`)
    await page.locator('.si-mail').waitFor()
    ok('walk: the age stands there before the address', /at least 16/.test(await page.locator('main').innerText()))
    await both('start')
    await page.locator('.si-mail').fill(mail('young'))
    await button('Send me a code').click()
    await button('Fill in').click()
    await tick.waitFor()
    await button('Not now').click()
    await page.getByText(/^No account was made/).waitFor()
    ok('walk: who says no leaves no address behind', await page.locator('.si-mail').inputValue() === '' && one('SELECT COUNT(*) AS n FROM codes WHERE email = ?', mail('young')).n === 0)
    await page.locator('.si-mail').fill(mail('walk'))
    await button('Send me a code').click()
    await button('Fill in').click()
    await tick.waitFor()
    ok('walk: shown after the code, and it goes on with the tick alone', await button('Continue').isDisabled())
    ok('walk: both links open beside the page', JSON.stringify(await page.locator('.si-tick a').evaluateAll((a) => a.map((x) => [x.href, x.target]))) === JSON.stringify([[SET.TERMS_URL, '_blank'], [SET.PRIVACY_URL, '_blank']]))
    await both('texts')
    await tick.check()
    await both('texts-ticked')
    await button('Continue').click()
    await page.getByLabel('Name', { exact: true }).fill('Walker')
    await button('Continue').click()
    await page.waitForFunction(() => !document.querySelector('.si'))
    ok('walk: then the name, and one is in', true)
    await page.goto(`http://localhost:${port}/#/me?privacy`)
    await button('Add a passkey').click()
    await page.getByText('Passkey: ').first().waitFor()
  }
  const second = async () => {
    // The server was away between: only the part behind the # is new, so nothing was loaded by that. The page was open all the while: it is not asked in the middle of what it is at.
    const dialog = page.getByRole('dialog'), other = await as()
    await other.ask('more/account/local', 'walk_other'); const thread = await page.evaluate(async () => (await (await fetch('/api/community/messages/startThread', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"0":["walk_other"]}' })).json()).value.id)
    await page.goto(`http://localhost:${port}/#/messages/${thread}`)
    const box = page.getByRole('main').getByRole('textbox').first(); await box.fill('Half of it')
    await page.waitForTimeout(6000)   // nothing is to come: no question while the page is open
    ok('walk: with the page open nobody is asked about another wording', !(await dialog.count()))
    // An app on a phone: not opened, come back to after six minutes.
    const comeBack = () => page.evaluate(() => { const now = Date.now, show = (is) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => is }); document.dispatchEvent(new Event('visibilitychange')) }; show(true); Date.now = () => now() + 36e4; show(false); Date.now = now })
    const v = () => one('SELECT texts_version AS v FROM users WHERE email = ?', mail('walk')).v, at = (hash) => page.evaluate((x) => { location.hash = x }, hash), notNow = async () => { await button('Not now').click(); await dialog.waitFor({ state: 'detached' }) }
    await box.fill(''); await at('#/me'); await comeBack(); await at('#/explore'); await dialog.waitFor()
    ok('walk: come back to after a while it asks, and goes on with the tick alone', await button('Continue').isDisabled())
    await both('new-wording'); await notNow(); await comeBack(); await at('#/me'); await page.waitForTimeout(6000)   // nothing is to come: they said "Not now"
    ok('walk: "Not now" is not asked again at the next coming back', !(await dialog.count()) && v() === 'v1')
    await page.goto(`http://localhost:${port}/#/search`); await page.reload()
    const search = page.locator('input[type=search]').filter({ visible: true }).first(); await search.fill('Half')
    await page.waitForTimeout(6000)   // nothing is to come: no question while somebody types
    ok('walk: opened again it waits while one types', !(await dialog.count()) && await search.inputValue() === 'Half')
    await search.fill(''); await search.blur(); await dialog.waitFor(); await notNow()
    ok('walk: and asks when they are done', v() === 'v1')
    await page.goto(`http://localhost:${port}/#/messages/${thread}`); await page.reload(); await box.waitFor(); await box.fill('Half of it'); await box.blur()
    await page.waitForTimeout(36_000)   // nothing is to come: where one works it gives up after half a minute
    ok('walk: on a page where one writes it does not come at all, and what is half written stays', !(await dialog.count()) && await box.inputValue() === 'Half of it')
    let broke = 0; await page.route('**/api/**', (r) => (broke++ ? r.continue() : r.fulfill({ status: 500, body: '{"error":{"code":"unavailable","message":"Try again"}}' })))
    await page.goto(`http://localhost:${port}/#/me`); await page.reload(); await dialog.waitFor(); await page.unroute('**/api/**'); await tick.check(); await button('Continue').click(); await dialog.waitFor({ state: 'detached' })
    ok('walk: asked at the next opening, though its first answer was an error, and accepted', broke > 0 && v() === 'v2')
    await page.reload(); await page.waitForTimeout(5000)   // nothing is to come: it was accepted
    ok('walk: and then no more', !(await dialog.count()))
    db.prepare("UPDATE users SET texts_version = 'v1' WHERE email = ?").run(mail('walk'))
    await page.goto(`http://localhost:${port}/#/me?privacy`)
    await page.getByRole('button', { name: /^Sign out Your laps/ }).click()
    await button('Use a passkey').click()
    await tick.waitFor()
    ok('walk: by passkey another version is asked for too', true)
    await both('asked-again')
    await button('Not now').click()
    await button('Take everything out').waitFor()
    ok('walk: not now leaves two things to do, and a way back', await button('Close the account…').isVisible() && await button('Sign in again').isVisible() && !(await page.locator('.nav-face').count()))
    await both('refused')
    await button('Take everything out').click(); const [file] = await Promise.all([page.waitForEvent('download'), button('Save the file').click()]); if (await button('Done').isVisible().catch(() => false)) await button('Done').click()
    ok('walk: everything as a file', file.suggestedFilename().startsWith('pacer-walker-'))
    await button('Sign in again').click()
    await button('Use a passkey').waitFor()
    ok('walk: who asks to sign in again is not told that they are signed out', !(await page.getByText('You are signed out').count()))
    await button('Use a passkey').click()
    await tick.check()
    await button('Continue').click()
    await page.getByText('@walker').first().waitFor()
    ok('walk: and then one is in', one('SELECT texts_version AS v FROM users WHERE email = ?', mail('walk')).v === 'v2')
    ok(`walk: no error in the page ${errors.join(' | ')}`, !errors.length)
  }
  return { first, second, shot: (name) => page.screenshot({ path: join(to, `${name}.png`) }), close: () => browser.close() }
}
