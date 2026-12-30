// What somebody advised stands on Home by itself (reviews/said.ts): it goes with whoever is muted, blocked or takes it back, also where another answered the same question, and out of this browser with whoever signs out (SRV-98).
// PACER_SERVER=http://127.0.0.1:8787 node scripts/online/advised.mjs
import { chromium } from 'playwright'
import { as, monthOld, sampleDrive } from '../../../server/scripts/client.mjs'
const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787', run = Math.random().toString(36).slice(2, 8), h = (x) => `av_${x}_${run}`
let bad = 0
const line = async (what, f) => { let is; try { is = await f() } catch (e) { is = e.message.split('\n').slice(0, 3).join(' ') } if (is !== true) bad++; console.log(`${is === true ? 'ok  ' : 'FAIL'} ${what}${is === true ? '' : `: ${is}`}`) }
const [kim, rob, ann] = await Promise.all(['kim', 'rob', 'ann'].map((x) => as(h(x)))); await monthOld(kim, rob, ann)
for (const [w, x, name] of [[kim, 'kim', 'Kim'], [rob, 'rob', 'Rob Roe'], [ann, 'ann', 'Ann Lee']]) await w.ask('social/updateMe', { handle: h(x), name })
const g = await sampleDrive(), me = await kim.ask('social/me'), lap = await kim.ask('social/share', { track: { name: `Advised ${run}` }, lapTimeS: g.lapTimeS, trace: g.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
const q = await kim.ask('community/reviews/askReview', { key: `avq-${run}`, postId: lap.id, ask: 'How?', to: { anyone: true } }), say = (w, k, text) => w.ask('community/reviews/sendReview', q.id, { key: `avr-${k}-${run}`, notes: [{ atM: 300, kind: 'try', text }], first: 4, summary: text })
await say(rob, 'rob', 'Brake later, says Rob')
const b = await chromium.launch({ channel: 'chrome', args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost, EXCLUDE 127.0.0.1'] }), c = await b.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } }), [name, value] = kim.cookie().split('='), errors = []
await c.addCookies([{ name, value, url: BASE }]); /* Home of somebody with recordings */ await c.addInitScript(() => { const was = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return k === 'pacer.recent' ? '2' : was.call(this, k) } }); const p = await c.newPage(); p.setDefaultTimeout(15_000); p.on('pageerror', (e) => errors.push(e.message))
const line_ = (t) => p.locator('a.fd-open').filter({ hasText: t }), home = async () => { await p.goto('about:blank'); await p.goto(`${BASE}/#/`) }, gone = async (t) => { await p.locator('main').getByRole('heading').first().waitFor(); for (let i = 0; i < 40; i++) { if (!await line_(t).count()) { await p.waitForTimeout(1500); return !await line_(t).count() || 'back again' } await p.waitForTimeout(250) } return 'still there' }
const people = async (press) => { await p.evaluate((x) => { location.hash = `#/u/${x}` }, h('rob')); await p.getByRole('button', { name: 'More about Rob Roe' }).filter({ visible: true }).first().click(); await p.getByText('Mute, block or report').filter({ visible: true }).first().click(); await p.locator('dialog.soc-dialog').getByRole('button', { name: press }).click(); await p.locator('dialog.soc-dialog').getByRole('button', { name: 'Done' }).click(); await p.evaluate(() => { location.hash = '#/' }) }
/** What came of it, as the page after a recording writes it (CameNow.tsx). */
const kept = (answer) => p.evaluate(([id, review, answer]) => new Promise((ok) => { const o = indexedDB.open('pacer-community'); o.onsuccess = () => { const t = o.result.transaction('records', 'readwrite'); t.objectStore('records').put({ c: `~${id}|last-came`, id: 'last', v: { id: 'last', at: Date.now() + 1e6, n: 4, by: 'Rob', says: '0.20 s quicker there since', tone: 'gain', against: 'On 3 Dec', track: 'T', review, answer } }); t.oncomplete = () => { o.result.close(); ok() } } }), [me.id, q.id, answer])
const store = () => p.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer-community'); o.onsuccess = () => { const a = o.result.transaction('records').objectStore('records').getAll(); a.onsuccess = () => { o.result.close(); ok(JSON.stringify(a.result)) } } }))
const robs = (await kim.ask('community/reviews/reviewRequest', q.id)).reviews[0].id
await line('what was advised stands on Home', async () => { await home(); await p.goto(`${BASE}/#/lap/${lap.id}`); await home(); await line_('says Rob').first().waitFor(); return true })
await line('muted, it is gone at once, and not after five minutes', async () => { await people(/^Mute Rob/); return gone('says Rob') })
await line('muted, what came of it goes too, though another answered the same question', async () => { await say(ann, 'ann', 'Roll in, says Ann'); await kept(robs); await home(); return gone('What Rob said') })
await line('taken back, the same', async () => { await kim.ask('social/mute', h('rob'), false); await kept(robs); await rob.ask('more/undo/removeReview', robs); await home(); return gone('What Rob said') })
await line('signed out, none of it is left in this browser', async () => { await line_('says Ann').first().waitFor(); if (!(await store()).includes('says Ann')) return 'it was not there'; await p.goto(`${BASE}/#/me?privacy`); await p.getByRole('button', { name: /^Sign out Your laps/ }).click(); await p.getByText('You are signed out').first().waitFor(); return !(await store()).includes('says Ann') || 'it is' })
await line('no error on the page', () => !errors.length || errors.join(' | '))
await b.close()
process.exit(bad ? 1 : 0)
