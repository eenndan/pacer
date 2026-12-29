// What somebody has typed under a lap never goes (SRV-94): "a comment was lost while the film ran", said one who walked for us, and nobody found why by reading. Numbered words are typed one letter after the
// other while the lap plays, and in between comes what comes: another's comment, a corner chosen, another lap and back, the page anew, a window turned, the line gone and back, a send that fails or is late.
// At the end every word is in the field it was typed into or under that lap, and once. So on a lap's page and in Watch; and a comment one is changing stands there too, with what was written. By chance, and the same again by its number: PACER_SEED=7
// PACER_SERVER=http://localhost:8787 node scripts/online/typed.mjs
import { chromium } from 'playwright'
import { BASE, as, monthOld, sampleDrive } from '../../../server/scripts/client.mjs'
import { answers } from '../wait-guard.mjs'

const shots = process.argv[2], run = Math.random().toString(36).slice(2, 8), h = (x) => `ty_${x}_${run}`, [mia, rob] = await Promise.all(['mia', 'rob'].map((x) => as(h(x)))); await monthOld(mia, rob)
let bad = 0, seed = Number(process.env.PACER_SEED ?? 1)
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || saw === '' ? '' : `: ${saw}`}`) }, errors = [], STEPS = Number(process.env.PACER_STEPS ?? 16)
const chance = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }, pick = (a) => a[Math.floor(chance() * a.length)]
const drive = await sampleDrive(), lap = (f) => { const t = structuredClone(drive.trace); t.t = t.t.map((x) => Math.round(x * f * 1000) / 1000); t.speed = t.speed.map((v) => v / f); t.minSpeed = Math.min(...t.speed); t.maxSpeed = Math.max(...t.speed); return mia.ask('social/share', { key: `typed-${run}-${Math.round(f * 1000)}`, track: { id: drive.track.id }, lapTimeS: t.t.at(-1), trace: t, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' }) }
const browser = await chromium.launch({ channel: 'chrome', args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost, EXCLUDE 127.0.0.1'] })

const plays = async (p) => { const b = p.locator('main.soc').getByRole('button', { name: 'Play', exact: true }).and(p.locator('button:not([inert] *)')).filter({ visible: true }).first(); if (await b.count()) await b.click({ timeout: 400 }).catch(() => {}) }
/** As a finger does, where it is to be seen: `click` scrolls to what something lies over, and in Watch that is on to the next lap. Pressed for a second time as the comments were opening, on a slow machine one time in three, all that was typed then stood
 *  under that one, and was looked for under the first (SRV-99). */
const touch = async (p, b) => { const at = await b.evaluate((e) => { const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; return !e.closest('.w-item') ? 'any' : e.contains(document.elementFromPoint(x, y)) ? [x, y] : null }, null, { timeout: 1000 }).catch(() => null); if (at === 'any') await b.click({ timeout: 1000 }).catch(() => {}); else if (at) await p.mouse.click(...at) }
/** The comments are open: on a phone, and in Watch, one presses for them. */
async function opened(p, field, after = () => 'nothing') {
  for (const until = Date.now() + 30_000; ;) {
    if (await field.isVisible().catch(() => false)) return
    const b = p.locator('main.soc').getByRole('button', { name: /^(Comments?$|\d+ comments?|Add a comment|Comment on)/i }).and(p.locator('button:not([inert] *)')).filter({ visible: true }).first(); if (await b.count()) { await plays(p); await touch(p, b) }
    if (Date.now() > until) throw new Error(`no field at ${p.url()} after ${after()}: ${(await p.locator('body').innerText()).slice(0, 300)}`)
    await p.waitForTimeout(250)
  }
}
async function press(where, view, laps, page = 'lap') {
  const c = await browser.newContext({ serviceWorkers: 'block', viewport: view, locale: 'en-GB' }), i = rob.cookie().indexOf('='); await c.addCookies([{ name: rob.cookie().slice(0, i), value: rob.cookie().slice(i + 1), url: BASE }])
  const p = await c.newPage(); p.setDefaultTimeout(15_000); p.on('pageerror', (e) => errors.push(e.message))
  let at = 0, n = 0, phone = view.width < 700
  let held = 0, ran = 0
  const typed = [], did = [], field = p.getByRole('combobox', { name: /^(Add a comment|Reply to)/ }).last(), hash = () => `#/${page}/${laps[at].id}`, go = (x) => p.evaluate((y) => { location.hash = y }, x)
  const open = () => opened(p, field, () => did.slice(-3).join(', '))
  const play = () => plays(p), runs = () => p.evaluate(() => [...document.querySelectorAll('main.soc input[type=range], main.soc [role=slider]')].map((e) => e.value ?? e.getAttribute('aria-valuenow')).join())
  /** Into the field of this lap: the one of the lap before may stand there for a moment yet. */
  const into = async () => { for (let t = 0; ; t++) { await open(); try { await field.click({ timeout: 2500 }); await p.waitForTimeout(60); if (await field.evaluate((e) => e === document.activeElement)) return; if (t > 8) throw new Error(`the field does not keep the keyboard: ${await p.evaluate(() => { const a = document.activeElement; return `${a.outerHTML.slice(0, 160)}, of ${document.querySelectorAll('[role=combobox]').length} fields, dialogs ${[...document.querySelectorAll('dialog')].map((d) => `${d.className} ${d.open}`)}` })}`) } catch (e) { if (t > 5) throw e } } }
  const word = async () => { const w = `${where}${String(++n).padStart(3, '0')}gear`; if (!phone) await play(); await into(); await p.keyboard.press('End'); typed.push({ w, lap: at }); const was = await runs(); await p.keyboard.type(`${w} `, { delay: 25 }); if (await runs() !== was) ran++ }
  const HOLD = '**/api/community/places/commentAt', EVENTS = {
    'nothing': async () => {},
    'another comments': async () => { await mia.ask('social/comment', laps[at].id, `from mia ${n}`) },
    'a place is chosen': async () => { const r = p.getByRole('radiogroup', { name: 'What it is about' }).getByRole('radio'), k = await r.count(); if (k) await r.nth(Math.floor(chance() * k)).click({ timeout: 1500 }).catch(() => {}) },
    'played': play,
    'another lap and back': async () => { const was = at; at = 1 - at; await go(hash()); await open(); await word(); at = was; await go(hash()) },
    'another lap': async () => { at = 1 - at; await go(hash()) },
    'anew': async () => { await p.reload() },
    'pulled down': async () => { await p.evaluate(() => dispatchEvent(new Event('pacer:again'))) },
    'turned': async () => { phone = !phone; await p.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }) },
    'the line goes and comes': async () => { await c.setOffline(true); await word(); await p.waitForTimeout(900); await c.setOffline(false) },
    'put away': async () => { await p.keyboard.press('Escape') },
    'sent': async () => { await into(); await p.keyboard.press('Enter') },
    'sent, and written on': async () => { await p.route(HOLD, async (r) => { held++; await new Promise((y) => setTimeout(y, 1500)); await r.continue().catch(() => {}) }); await into(); await p.keyboard.press('Enter'); await word(); await p.waitForTimeout(2200); await p.unroute(HOLD) },
    'sent, and refused': async () => { await p.route(HOLD, (r) => (held++, r.fulfill({ status: 400, contentType: 'application/json', body: '{"error":{"code":"invalid","message":"Not now."}}' }))); await into(); await p.keyboard.press('Enter'); await word(); await p.waitForTimeout(600); await p.unroute(HOLD) },
    'sent, and gone on': async () => { await p.route(HOLD, async (r) => { held++; await new Promise((y) => setTimeout(y, 1200)); await r.continue().catch(() => {}) }); await into(); await p.keyboard.press('Enter'); at = 1 - at; await go(hash()); await p.waitForTimeout(1800); await p.unroute(HOLD) },
    'sent, and closed': async () => { await p.route(HOLD, async (r) => { held++; await new Promise((y) => setTimeout(y, 1200)); await r.continue().catch(() => {}) }); await into(); await p.keyboard.press('Enter'); await p.unroute(HOLD); await p.reload() },
  }
  await p.goto(`${BASE}/${hash()}`); await open(); await play()
  // Each once, and then by chance.
  const order = [...Object.keys(EVENTS)].map((x) => [chance(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); while (order.length < STEPS) order.push(pick(Object.keys(EVENTS)))
  const all = async () => { const out = ['', '']; for (const k of [0, 1]) { const said = (await rob.ask('community/places/threadAt', laps[k].id, 'new').catch(() => null)) ?? (await rob.ask('social/comments', laps[k].id)); out[k] = JSON.stringify(said) } return out }
  const lost = async () => { const kept = await p.evaluate((ids) => ids.map((id) => sessionStorage.getItem(`pacer.words.${id}`) ?? ''), laps.map((l) => l.id)), is = await field.inputValue({ timeout: 1000 }).catch(() => ''), under = await all(); return typed.flatMap(({ w, lap: k }) => { const many = (kept[k].split(w).length - 1) + (under[k].split(w).length - 1), off = (k === at && !is.includes(w) && kept[k].includes(w)); return many === 1 && !off ? [] : [`${w} ${many} times${off ? ', not in the field' : ''}`] }) }
  for (const what of order) {
    did.push(what); if (process.env.PACER_TELL) console.log(`     ${new Date().toISOString().slice(14, 23)} ${where} ${what}`)
    try { await open(); await word(); await EVENTS[what](); await open() } catch (e) { if (shots) await p.screenshot({ path: `${shots}/${where}-stopped.png` }); ok(`${where}: ${what}`, false, e.message.split('\n').slice(0, 3).join(' ')); break }
    let gone = await lost(); for (let t = 0; gone.length && t < 24; t++) { await p.waitForTimeout(500); await open().catch(() => {}); gone = await lost() }   // turned, the comments may close a moment after they were seen: what was typed is kept, and the field is to be opened for it
    if (gone.length) { ok(`${where}: every word is there once after "${did.slice(-3).join('", "')}"`, false, gone.join('; ')); for (const g of gone) typed.splice(typed.findIndex((x) => g.startsWith(x.w)), 1) }
  }
  ok(`${where}: ${typed.length} words, each there once: ${did.length} times something came between, and the lap ran under ${ran}`, typed.length >= order.length / 2 && held > 1 && ran > 3, `only ${typed.length}, ${held} sends held, and the lap ran under ${ran} words`)
  await c.close()
}
/** One's own comment, written anew: what of it stands there is nobody's to take either, until it is saved or one cancels. */
async function change(where, view, laps) {
  const c = await browser.newContext({ serviceWorkers: 'block', viewport: view, locale: 'en-GB' }), i = rob.cookie().indexOf('='); await c.addCookies([{ name: rob.cookie().slice(0, i), value: rob.cookie().slice(i + 1), url: BASE }])
  const p = await c.newPage(); p.setDefaultTimeout(15_000); p.on('pageerror', (e) => errors.push(e.message)); const go = (x) => p.evaluate((y) => { location.hash = y }, `#/lap/${x}?talk`), field = p.getByRole('combobox', { name: 'Your comment' }), on = () => opened(p, p.locator('.cm-form').last())
  const [here, there] = laps, first = `Brake at the board ${where}`; await rob.ask('social/comment', here.id, first); await p.goto(`${BASE}/#/lap/${here.id}?talk`); await on()
  const edit = async (text) => { await p.locator('.cm-list li', { hasText: text }).last().getByRole('button', { name: 'More about your comment' }).click(); await p.getByRole('dialog').last().getByRole('button', { name: 'Edit' }).click(); await field.waitFor() }
  await edit(first); await field.press('End'); await p.keyboard.type(', and not later', { delay: 20 })
  const now = `${first}, and not later`, same = async (what) => ok(`${where}: a comment one is changing, ${what}`, await field.waitFor({ timeout: 8000 }).then(() => field.inputValue(), () => 'it is not being changed any more').then((v) => v === now || (console.log(`     ${v}`), false)))
  await go(there.id); await p.waitForFunction((id) => location.hash.includes(id), there.id); await on(); await p.waitForTimeout(600); await go(here.id); await on(); await same('another lap and back')
  await p.reload(); await on(); await same('the page anew')
  // Emptied, and the list drawn anew by a press beside it: the field is still there.
  await field.fill(''); await p.locator('.cm-list').last().getByRole('button', { name: /^React to/ }).last().click(); await p.locator('.cm-felt').last().waitFor(); ok(`${where}: emptied, the field stays`, await field.count() === 1 && await field.inputValue() === ''); await field.pressSequentially(now, { delay: 10 })
  const SAVE = '**/api/social/editComment', save = () => p.locator('.soc-rewrite').getByRole('button', { name: 'Save' }).click()
  await p.route(SAVE, (r) => r.fulfill({ status: 400, contentType: 'application/json', body: '{"error":{"code":"invalid","message":"Not now."}}' })); await save(); await p.getByText('Not now.').first().waitFor(); await p.unroute(SAVE); await p.reload(); await on(); await same('refused, and the page anew')
  // The answer is late, and one writes on after another lap.
  let let_ = () => {}; const held = new Promise((y) => (let_ = y)); await p.route(SAVE, async (r) => { await held; await r.continue().catch(() => {}) }); await save(); await go(there.id); await on(); await p.waitForTimeout(600); await go(here.id); await on(); await field.press('End'); await p.keyboard.type(' at all', { delay: 20 }); const answered = p.waitForResponse(SAVE); let_(); await answered; await p.waitForTimeout(800); ok(`${where}: written on before the answer to the save came: it stays`, await field.inputValue().catch(() => 'it is gone') === `${now} at all`)   // nothing is to come: the answer is here, and it takes nothing away
  await p.unroute(SAVE); await field.fill(now)
  // Saved, and the page gone before the answer: it is not there as if it had not been.
  await p.route(SAVE, async (r) => { await r.fetch(); await new Promise((y) => setTimeout(y, 3000)); await r.abort().catch(() => {}) }); await field.fill(`${now}!`); await save(); await answers(p, async ([id, x]) => (await (await fetch('/api/community/places/commentsAt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: id }) })).text()).includes(x), [here.id, `${now}!`]); await p.unroute(SAVE); await p.reload(); await on(); await p.getByText(`${now}!`).first().waitFor(); ok(`${where}: saved as the page went, it is not to be saved again`, !await field.count())
  await edit(`${now}!`); await field.fill(now)
  await p.locator('.soc-rewrite').getByRole('button', { name: 'Save' }).click(); await p.getByText(now).first().waitFor(); await p.reload(); await on(); ok(`${where}: saved, it is there once, and nothing is left of it`, await answers(p, (x) => document.querySelector('.cm-list')?.innerText.split(x).length === 2, now, { timeout: 8000 }).catch(() => false) && !await field.count())
  await edit(now); await field.press('End'); await p.keyboard.type(' or so'); await p.locator('.soc-rewrite').getByRole('button', { name: 'Cancel' }).click(); await p.reload(); await on(); await p.getByText(now).first().waitFor(); ok(`${where}: cancelled, nothing is left of it`, !await field.count())
  await c.close()
}
try {
  const laps = await Promise.all([lap(1.2), lap(1.23)])
  await change('desk', { width: 1440, height: 900 }, laps)
  await change('phone', { width: 390, height: 844 }, laps)
  if (process.env.PACER_ONLY !== 'change') {
  await press('desk', { width: 1440, height: 900 }, laps)
  await press('phone', { width: 390, height: 844 }, laps)
  await press('watch', { width: 390, height: 844 }, laps, 'watch')
  }
} catch (e) { ok(`stopped: ${e.message.split('\n').slice(0, 4).join(' ')}`, false) }
ok('no page error', !errors.length, errors.slice(0, 4).join(' | '))
await browser.close()
process.exit(bad ? 1 : 0)
