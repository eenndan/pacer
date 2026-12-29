// One who keeps order alone, on a phone (SRV-98, web/docs/walks/2026-12-29-one-who-keeps-order.md): a child and a threat first, a list that does not move under the finger and stands as it was when one comes back to it, a
// report in words that is acted on where it stands, a word to somebody. PACER_SERVER=http://127.0.0.1:8787 [PACER_STATE=...] node scripts/online/keeper.mjs [folder for pictures]
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { as, monthOld, sampleDrive } from '../../../server/scripts/client.mjs'
import { stateOf } from '../../../server/scripts/state.mjs'
const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787', shots = process.argv[2], run = Math.random().toString(36).slice(2, 8), h = (x) => `ke_${x}_${run}`
let bad = 0, n = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is || !more ? '' : `: ${more}`}`) }
const N = { boss: 'Kim Order', ann: 'Ann Ode', ben: 'Ben Fry', cid: 'Cid Lowe', vik: 'Vik' }, W = Object.fromEntries(await Promise.all(Object.keys(N).map(async (x) => [x, await as(h(x))]))), { boss, ann, ben, cid } = W
spawnSync(process.execPath, [fileURLToPath(new URL('../../../server/scripts/staff.mjs', import.meta.url)), h('boss'), '--state', stateOf(BASE)])
for (const x in N) await W[x].ask('social/updateMe', { handle: h(x), name: N[x] }); await monthOld(ann, ben, cid)
const g = await sampleDrive(), share = (w, caption) => w.ask('social/share', { track: { name: `Keeper ${run}` }, lapTimeS: g.lapTimeS, trace: g.trace, vehicleClass: 'Senior', conditions: 'Dry', caption, visibility: 'public' }), lap = await share(ann, 'First'), words = []
for (let i = 0; i < 6; i++) { const c = await ben.ask('social/comment', lap.id, `Joke ${i} of ${run}`); words.push(c); await cid.ask('social/report', 'comment', c.id, 'Rude or hateful') }
const slip = await share(ben, 'On another track'); await cid.ask('social/report', 'lap', slip.id, 'Something else')
const threat = await ben.ask('social/comment', lap.id, `I wait for you at the car park ${run}`); await cid.ask('social/report', 'comment', threat.id, 'Threatens somebody')
await (await as()).ask('more/notices/tell', { where: 'Messages', why: `The man is @${h('vik')}. My daughter is @${h('ann')}, she is 14.`, mail: `father_${run}@example.test`, true: true })

const browser = await chromium.launch({ channel: 'chrome', args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost, EXCLUDE 127.0.0.1'] }), errors = []
const open = async (size = [390, 844], theme = 'light') => { const c = await browser.newContext({ viewport: { width: size[0], height: size[1] } }), [name, value] = boss.cookie().split('='); await c.addCookies([{ name, value, url: BASE }]); const p = await c.newPage(); p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${BASE}/#/staff`); await p.locator('.stf-one').first().waitFor(); await p.evaluate((x) => { document.documentElement.dataset.theme = x }, theme); return p }
const p = await open(), one = (text) => p.locator('.stf-one').filter({ hasText: text }).first(), button = (l, name) => l.getByRole('button', { name, exact: true }), sheet = p.locator('dialog.k-sheet').last(), top = async (l) => Math.round((await l.boundingBox()).y), shot = async (what, q = p) => { if (shots) { await q.waitForTimeout(400); await q.screenshot({ path: `${shots}/${++n}-${what}.png` }) } }
const line = async (what, f) => { try { const is = await f(); ok(what, is === undefined || is === true, String(is)) } catch (e) { ok(what, false, e.message.split('\n').slice(0, 3).join(' ')) } }
await line('a threat, and what somebody wrote, stand under "Look at these first", the jokes after them', async () => { const part = p.getByRole('region', { name: /^Look at these first/ }); await shot('first'); const t = await part.innerText(); return (t.includes('car park') && t.includes('she is 14') && !t.includes('Joke')) || t.slice(0, 600) })
await line('nothing moves as something is decided: neither what is above nor what comes next', async () => {
  const a = one(`Joke 1 of ${run}`), next = one(`Joke 2 of ${run}`); await a.scrollIntoViewIfNeeded(); const was = [await top(a), await top(next)]
  await button(a, 'Nothing wrong').click(); await button(a, 'Undo').waitFor(); await shot('decided'); const is = [await top(a), await top(next)]; return (is.join() === was.join() && await button(a, 'Undo').isVisible() && await button(a, 'Hide…').count() === 0) || `${was} ${is}` })
await line('gone to a lap and back, it stands as it was', async () => { const s = one(slip.caption ?? 'On another track'); await s.scrollIntoViewIfNeeded(); await s.getByRole('link', { name: 'Ben Fry' }).click(); await p.waitForURL(/#\/lap\//); await p.goBack(); await button(one(`Joke 1 of ${run}`), 'Undo').waitFor(); return await p.getByText('You decided 1.').count() === 1 })
await line('a word to somebody: it stays, and they read it', async () => { const s = one('On another track'); await button(s, 'Write to them…').click(); await sheet.getByLabel('What do you write?').fill('Is that not the other track?'); await shot('write'); await button(sheet, 'Send it').click(); await s.getByText(/They are written to/).first().waitFor(); return (await ben.ask('social/activity')).items.some((i) => i.text?.includes('Is that not the other track?')) && !!(await cid.ask('social/post', slip.id)).id })
await line('whoever reports a lap as none says why in a few words, and says it again, and staff read it beside the reason', async () => {
  const odd = await share(ben, 'Quick one'), WHY = 'It cuts the last corner, look at 0:41'
  for (const [size, theme] of [[[390, 844], 'light'], [[390, 844], 'dark']]) {
    const c = await browser.newContext({ viewport: { width: size[0], height: size[1] }, colorScheme: theme }), [name, value] = cid.cookie().split('='); await c.addCookies([{ name, value, url: BASE }]); const q = await c.newPage(); q.setDefaultTimeout(15_000); q.on('pageerror', (e) => errors.push(e.message))
    await q.goto(`${BASE}/#/lap/${odd.id}`); await q.getByRole('button', { name: 'More', exact: true }).first().click(); await q.getByText('Mute, block or report').filter({ visible: true }).first().click(); const d = q.locator('dialog.soc-dialog'); await d.getByRole('button', { name: /^Report the lap/ }).click(); await d.getByRole('radio', { name: 'Not a real lap' }).check(); await shot(`why-${theme}`, q); if (shots) { await q.setViewportSize({ width: 1440, height: 900 }); await shot(`why-wide-${theme}`, q) }
    await d.getByLabel(/^Why, in about ten words/).fill(WHY); await d.getByRole('button', { name: 'Report', exact: true }).click(); await d.getByText('Thank you. We will look at it.').waitFor(); await c.close()
  }
  const q = await open(), s = q.locator('.stf-one').filter({ hasText: WHY }); await s.waitFor(); await s.scrollIntoViewIfNeeded(); await shot('why-staff', q); const t = await s.innerText(), first = await q.getByRole('region', { name: /^Look at these first/ }).innerText(); await q.context().close(); return (/“Not a real lap”, and why/.test(t) && !first.includes(WHY)) || t })
await line('whom the words name is offered, and nobody is chosen: the first of them may be the child', async () => { const s = one('she is 14'); await button(s, 'Hide or shut what they mean…').click(); const names = await sheet.locator('.stf-names button').allInnerTexts(); await shot('names'); return (names.length === 2 && await sheet.getByLabel('Link or @name').inputValue() === '') || names.join() })
await line('shut by that name, the report is settled with it, and who hears it is said', async () => { await sheet.getByRole('button', { name: `@${h('vik')}`, exact: true }).click(); await sheet.getByLabel(/^Why\?/).fill('You wrote to her again.'); await button(sheet, `Shut @${h('vik')}'s account`).click(); const s = one('she is 14'); await s.getByText('Whoever wrote gets a mail within half an hour').waitFor(); await shot('settled'); return !!(await cid.raw('social/user', h('vik'))).error })
await line('"Undo" at the report opens the account as well', async () => { const s = one('she is 14'); await button(s, 'Undo').click(); await button(s, 'Hide or shut what they mean…').waitFor(); return (await cid.ask('social/user', h('vik'))).user.handle === h('vik') })
await line('begun anew, what was decided is gone from it', async () => { await p.getByRole('button', { name: 'Begin anew' }).click(); await one(`Joke 1 of ${run}`).waitFor({ state: 'detached' }); return await one(`Joke 2 of ${run}`).count() === 1 })
if (shots) for (const [size, theme] of [[[390, 844], 'dark'], [[1440, 900], 'light'], [[1440, 900], 'dark']]) await shot(`${size[0]}-${theme}`, await open(size, theme))
ok('no error on the page', !errors.length, errors.join(' | '))
await browser.close()
process.exit(bad ? 1 : 0)
