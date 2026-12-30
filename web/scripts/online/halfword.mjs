// A half message, and an older half of the same one that is read only once somebody types (SRV-97.39): PACER_SERVER=http://127.0.0.1:8787 node scripts/online/halfword.mjs
import { chromium } from 'playwright'
import { as } from '../../../server/scripts/client.mjs'

const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787', run = Date.now().toString(36).slice(-6), h = (x) => `hw_${x}_${run}`, [ada, bo] = await Promise.all(['ada', 'bo'].map((x) => as(h(x))))
let bad = 0
const ok = (what, is, more = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is ? '' : `: ${more}`}`) }
await ada.ask('social/follow', h('bo')); await bo.ask('social/follow', h('ada'))
const thread = (await ada.ask('community/messages/startThread', [h('bo')])).id, browser = await chromium.launch({ channel: 'chrome' })
try {
  const c = await browser.newContext({ serviceWorkers: 'block' }), [name, value] = ada.cookie().split('='); await c.addCookies([{ name, value, url: BASE }])
  const field = (p) => p.getByRole('textbox', { name: /message/i }).first(), open = async (init) => { const p = await c.newPage(); p.setDefaultTimeout(20_000); if (init) await p.addInitScript(init); await p.goto(`${BASE}/#/messages/${thread}`); await field(p).waitFor(); return p }
  /** What is said of it on the shelf of this browser. */
  const shelf = (p) => p.evaluate((id) => new Promise((ok) => { const q = indexedDB.open('pacer-community'); q.onsuccess = () => { const r = q.result.transaction('records').objectStore('records').getAll(); r.onsuccess = () => { q.result.close(); ok(r.result.filter((x) => x.id === `typed.${id}`).map((x) => (x.v.v === null ? '' : JSON.parse(x.v.v).text)).join(' / ')) } } }), thread)
  const come = async (f, is) => { let v; for (const end = Date.now() + 9000; Date.now() < end;) { v = await f(); if (is(v)) break; await new Promise((go) => setTimeout(go, 100)) } return v }
  const first = await open(); await field(first).fill('Shall we meet at nine')
  ok('the older half is kept', await come(() => shelf(first), (v) => v === 'Shall we meet at nine') === 'Shall we meet at nine', await shelf(first))
  await first.close()
  // The drafts are read 2.5 s late, as in a slow browser.
  const slow = () => { const all = IDBObjectStore.prototype.getAll; IDBObjectStore.prototype.getAll = function (k, ...a) { const r = all.call(this, k, ...a); if (!/my-drafts/.test(JSON.stringify(k?.lower ?? ''))) return r; return { get result() { return r.result }, get error() { return r.error }, set onsuccess(f) { r.onsuccess = () => setTimeout(f, 2500) }, set onerror(f) { r.onerror = f } } } }, late = await open(slow)
  await field(late).pressSequentially('and bring the tyres')
  const both = (v) => /Shall we meet at nine/.test(v) && /and bring the tyres/.test(v), shown = await come(() => field(late).inputValue(), both)
  ok('both halves stand in the field', both(shown), shown)
  await field(late).press('End'); await field(late).pressSequentially('!')
  const at = await come(() => shelf(late), (v) => both(v) && v.endsWith('!')); ok('and both are kept, with what is typed after', both(at) && at.endsWith('!'), at)
  await late.close()
  // Sent before the shelf was read: it does not stand in the field once more.
  const quick = await open(slow); await quick.waitForTimeout(3500)   // nothing is to come: the shelf is read after 2.5 s
  await field(quick).fill('See you there'); await come(() => shelf(quick), (v) => v === 'See you there'); await quick.reload(); await field(quick).waitFor(); await come(() => field(quick).inputValue(), (v) => v === 'See you there'); await field(quick).press('End'); await quick.getByRole('button', { name: 'Send', exact: true }).click()
  await quick.waitForTimeout(4500); ok('what was sent before that does not come back', await field(quick).inputValue() === '', await field(quick).inputValue()); await quick.close()   // nothing is to come: the shelf is read by then
  { const p = await open(); await field(p).fill('Shall we meet at nine and bring the tyres'); await come(() => shelf(p), (v) => /tyres$/.test(v)); await p.close() }
  // Taken out again, it does not come back; and a thread that was only looked at has no draft.
  const last = await open(); await come(() => field(last).inputValue(), both); await field(last).fill(''); await come(() => shelf(last), (v) => v === ''); await last.close()
  const none = await open(); await none.waitForTimeout(1500)   // nothing is to come: what was taken out
  ok('what was taken out stays out', await field(none).inputValue() === '', await field(none).inputValue())
} catch (e) { ok('it went through', false, e.message.split('\n')[0]) } finally { await browser.close() }
process.exit(bad ? 1 : 0)
