// What is said to who does not see it, and where the keys are, in what came in December (SRV-105): times typed in a paddock, a driver put right, an account closed, laps chosen in a chat. Eight people had tried it, four of them by ear.
// PACER_SERVER=http://localhost:8787 node scripts/online/heard.mjs
import { chromium } from 'playwright'
import { BASE, as, monthOld, sampleDrive } from '../../../server/scripts/client.mjs'

const run = Math.random().toString(36).slice(2, 8), h = (x) => `hd_${x}_${run}`, [ruth, ben, mia, jon] = await Promise.all(['ruth', 'ben', 'mia', 'jon'].map((x) => as(h(x)))); await monthOld(ruth, ben, mia, jon)
let bad = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || saw === '' ? '' : `: ${saw}`}`) }, errors = []
const line = async (what, f) => { try { const r = await f(); ok(what, r === true || r === undefined, r) } catch (e) { ok(what, false, e.message.split('\n').slice(0, 3).join(' ')) } }
for (const w of [mia, jon]) await w.ask('social/setPrivacy', { messages: 'everyone' })
const drive = await sampleDrive(), lap = (f) => { const t = structuredClone(drive.trace); t.t = t.t.map((x) => Math.round(x * f * 1000) / 1000); t.speed = t.speed.map((v) => v / f); t.minSpeed = Math.min(...t.speed); t.maxSpeed = Math.max(...t.speed); return mia.ask('social/share', { key: `heard-${run}-${Math.round(f * 1000)}`, track: { id: drive.track.id }, lapTimeS: t.t.at(-1), trace: t, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' }) }
await lap(1.2); await lap(1.22)
const club = await ruth.ask('social/makeClub', { name: `Heard ${run}`, about: '' }); await ben.ask('social/joinClub', club.id)
const chat = await jon.ask('community/messages/startThread', [h('mia')]); for (const text of ['Show me two laps', 'Your best ones']) await jon.ask('community/messages/send', chat.id, { key: `heard-${run}-${text.length}`, text })
const browser = await chromium.launch({ channel: 'chrome', args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost, EXCLUDE 127.0.0.1'] })
/** All that a live region says, that was there before its words: `__said`. */
const listen = () => {
  const LIVE = '[aria-live=polite], [role=status], [role=alert]', known = new WeakSet(), last = new WeakMap()
  window.__said = []
  const look = () => { for (const r of document.querySelectorAll(LIVE)) { const t = r.textContent.trim().replace(/\s+/g, ' '); if (!known.has(r)) { known.add(r); last.set(r, r.matches('[role=alert]') ? '' : t) } if (last.get(r) !== t) { last.set(r, t); if (t) window.__said.push(t) } } }
  new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-live'] })
}
// Without the app being put by: 800 files, out of a server on the same machine, just as the first pages are pressed (SRV-94). `first`, `person`, `tabs`, `together` and others go with it.
const desk = async (who, at) => { const c = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 800 }, locale: 'en-GB' }), i = who.cookie().indexOf('='); await c.addCookies([{ name: who.cookie().slice(0, i), value: who.cookie().slice(i + 1), url: BASE }]); await c.addInitScript(listen); const p = await c.newPage(); p.setDefaultTimeout(15_000); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${BASE}/${at}`); return p }
const said = async (p, re, ms = 4000) => { for (let i = 0; i < ms / 100; i++) { const all = await p.evaluate(() => window.__said); if (all.some((x) => re.test(x))) return true; await p.waitForTimeout(100) } return `heard: ${(await p.evaluate(() => window.__said)).slice(-6).join(' | ')}` }, deaf = (p) => p.evaluate(() => { window.__said.length = 0 })
const on = (p) => p.evaluate(() => { const a = document.activeElement; return a === document.body ? 'nothing' : (a.ariaLabel ?? a.labels?.[0]?.textContent ?? a.textContent).trim().slice(0, 80) })
/** The focus is on what is called so, once it is; else on what it stayed. */
const at = async (p, re) => { for (let i = 0; i < 40; i++) { if (re.test(await on(p))) return true; await p.waitForTimeout(100) } return `on ${await on(p)}` }
try {
  const page = await desk(ruth, `#/club/${club.id}`), main = page.locator('main.soc'), sheet = page.locator('dialog.k-sheet').last(), key = (...k) => (async () => { for (const x of k) await page.keyboard.press(x) })(), type = async (k, t) => { await page.keyboard.type(k); await key('Enter'); await page.keyboard.type(t); await key('Enter') }
  await main.getByRole('button', { name: 'New', exact: true }).click(); await sheet.getByRole('button', { name: /^A race/ }).click(); await sheet.getByRole('button', { name: 'Begin' }).click(); await page.waitForURL(/#\/race\//)
  await line('drivers typed line by line: not each letter is said', async () => {
    const box = main.getByLabel('The drivers'); await box.focus(); await page.waitForTimeout(300); await deaf(page)
    for (const c of '12 Hana Ito\n7 Ben Okoro\n21 Anna Weiss') await page.keyboard.type(c, { delay: 25 })
    const n = await page.evaluate(() => window.__said.length), then = await said(page, /3 new drivers/); return n ? `${n} times while it was typed` : then
  })
  await main.getByRole('button', { name: 'Put in 3 drivers' }).click(); await main.getByRole('button', { name: 'Type the times of heat 1' }).click(); await page.waitForTimeout(400)
  await line('each time is said, and nothing over it', async () => { await deaf(page); await type('12', '44.5'); const is = await said(page, /Hana Ito, 44\.500: 1st so far/)
    await page.waitForTimeout(6500)   // nothing is to come: what is not sent yet is said after five seconds, and this has gone
    const all = await page.evaluate(() => window.__said.filter((x) => /sent|No kart/i.test(x))); return is !== true ? is : !all.length || all.join(' | ') })
  await line('a time that is refused is typed over by the next', async () => { await type('7', 'abc'); const is = await said(page, /time looks like/); if (is !== true) return is; await page.keyboard.type('45.001'); await key('Enter'); return said(page, /Ben Okoro, 45\.001: 2nd so far/) })
  await line('"Typed wrong": what was struck out is said, and the next kart can be typed', async () => { await main.getByRole('button', { name: 'Typed wrong' }).focus(); await key('Enter'); const is = await said(page, /Ben Okoro, 45\.001 is struck out/); return is !== true ? is : at(page, /Kart/) })
  await type('7', '44.1'); await type('21', '46.0')
  await line('a driver put right in the sheet: the focus is on that driver again, wherever they stand by then', async () => {
    const row = main.getByRole('button', { name: /^1st, Kart 7, Ben Okoro/ }); await row.focus(); await key('Enter'); await sheet.getByRole('button', { name: 'Strike out 44.100' }).focus(); await key('Enter')
    let is = await said(page, /Why does it not/); if (is !== true) return is
    await sheet.getByRole('button', { name: 'Typed wrong' }).focus(); await key('Enter'); is = await said(page, /44\.100 struck out\. Heat 1: no time/); if (is !== true) return is
    await sheet.getByLabel('Another time in heat 1').focus(); await page.keyboard.type('47.2'); await key('Enter'); is = await said(page, /47\.200 added\. Heat 1: 47\.200 counts, 3rd/); if (is !== true) return is
    await key('Escape'); await sheet.waitFor({ state: 'detached' }); return at(page, /Ben Okoro/)
  })
  await line('the arrows go past a heat with nothing in it', async () => { await main.locator('.cb-tabs').getByText('Heat 1', { exact: true }).focus(); await key('ArrowRight'); await main.getByRole('heading', { name: 'Heat 2' }).waitFor(); return at(page, /^Heat 2/) })
  await line('"A kart was changed": one can type at once', async () => { await main.getByRole('button', { name: 'A kart was changed' }).focus(); await key('Enter'); await sheet.waitFor(); const is = await at(page, /The kart they had/); await key('Escape'); return is })

  // ---- a chat
  const p = await desk(mia, `#/messages/${chat.id}`), pick = p.locator('dialog.k-sheet').last()
  await p.getByText('Your best ones').last().waitFor();
  await line('a conversation opened: the focus is on whose it is, and not all of it is read out', async () => { const is = await at(p, new RegExp(h('jon')))
    await p.waitForTimeout(1500)   // nothing is to come: what was said before
    const all = await p.evaluate(() => window.__said.filter((x) => /Show me two laps/.test(x)).length); return is !== true ? is : !all || `read out ${all} times` })
  await line('what comes then is', async () => { await jon.ask('community/messages/send', chat.id, { key: `heard-${run}-late`, text: 'Are you there?' }); return said(p, /Are you there\?/, 40_000) })
  await line('laps chosen are counted, and what is attached is said', async () => {
    await p.getByRole('button', { name: 'Attach a lap or a comparison' }).focus(); await p.keyboard.press('Enter'); const rows = pick.locator('.ap-list button[aria-pressed]'); await rows.nth(1).waitFor()
    for (const [i, re] of [[0, /^1 lap chosen/], [1, /^2 laps chosen/], [1, /^1 lap chosen/], [1, /^2 laps chosen/]]) { await deaf(p); await rows.nth(i).focus(); await p.keyboard.press('Enter'); const is = await said(p, re); if (is !== true) return `${re}: ${is}` }
    await pick.getByRole('button', { name: 'Attach both' }).focus(); await p.keyboard.press('Enter'); const is = await said(p, /^Attached: /); return is !== true ? is : at(p, /Message to/)
  })
  ok('no error on the page', !errors.length, errors.join(' | '))
} catch (e) { ok(`the walk went on: ${e.message.split('\n').slice(0, 3).join(' ')}`, false) } finally { await browser.close() }
process.exit(bad ? 1 : 0)
