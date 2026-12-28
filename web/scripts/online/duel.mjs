// A duel as its two live it, over a week, in two browsers with real clicks (SRV-97): PACER_SERVER=http://127.0.0.1:8800 npx tsx scripts/online/duel.mjs [folder for pictures]
// Ann challenges, Ben accepts; what either drives, or takes away, shows on the other's open page by itself; too near for GPS is level, and says how far ahead is ahead; at the end a draw is one for both.
// Days go by in the server's own database, on this machine alone.
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://127.0.0.1:8787', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 7), DAY = 864e5
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message) }
const browser = await chromium.launch({ ...(process.env.PACER_CHROME ? { executablePath: process.env.PACER_CHROME } : { channel: 'chrome' }), args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost, EXCLUDE 127.0.0.1'] }), errors = []
async function person(name, viewport) {
  const page = await (await browser.newContext({ viewport })).newPage(), handle = `${name}_${salt}`
  page.setDefaultTimeout(15_000)
  page.on('pageerror', (e) => errors.push(`${name} ${e.message}`))
  await page.goto(BASE)
  await page.evaluate(async (h) => { await fetch('/api/more/account/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 0: h }) }) }, handle)
  const p = { page, handle, on: (role, n) => page.getByRole(role, typeof n === 'string' ? { name: n, exact: true } : { name: n }), lead: page.locator('.du-lead'), open: async (h) => { await page.goto(`${BASE}/${h}`); await page.reload() }, shot: async (n) => { if (shots) await page.screenshot({ path: `${shots}/${n}-${name}.png` }) },
    says: async (what, re) => { const t = Date.now(); await p.lead.filter({ hasText: re }).waitFor({ timeout: 10_000 }).catch(() => {}); const is = (await p.lead.innerText().catch(() => 'nothing')).replace(/\s+/g, ' '); ok(`${what}, after ${Date.now() - t} ms: ${is}`, re.test(is)) },
    ask: async (path, ...args) => { const r = await page.evaluate(async ([path, args]) => (await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(args.map((v, i) => [i, v]))) })).json(), [path, args]); if (r.error) throw new Error(`${path}: ${r.error.message}`); return r.value } }
  await page.reload()
  return p
}
try {
  const [ann, ben] = await Promise.all([person('ann', { width: 1440, height: 900 }), person('ben', { width: 390, height: 844 })])
  let given; for (let n = 1; ; n++) { given = await ann.ask('social/post', `s${n}`); if (!given.trace.logger) break }
  delete given.trace.openMs; delete given.trace.drift
  const r3 = (x) => Math.round(x * 1000) / 1000, base = given.lapTimeS, mid = (v) => { const m = (Math.min(...v) + Math.max(...v)) / 2; return v.map((x) => x - m) }
  /** The sample's lap in another time, by a receiver that is `m` off, here to one side and there to the other. */
  const drive = (s, m) => { const l = given.trace, k = s / l.t.at(-1), speed = l.speed.map((v) => v / k), n = l.t.length - 1, off = (f) => l.t.map((_, i) => m * Math.sin((2 * Math.PI * f * i) / n + f)); return { ...l, t: l.t.map((t, i) => (i === n ? s : r3(t * k))), speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed), x: mid(l.x.map((x, i) => x + off(1)[i])), y: mid(l.y.map((y, i) => y + off(2)[i])) } }
  const share = (p, d, m, track) => p.ask('social/share', { track, lapTimeS: r3(base + d), trace: drive(r3(base + d), m), vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
  const track = { id: (await share(ann, 0, 0, { name: `Duel ${salt}` })).track.id }
  await share(ben, 0.6, 0, track)
  await ann.open('#/duels')
  await ann.on('button', 'New duel').click()
  await ann.on('searchbox', 'Find a driver').fill(ben.handle)
  await ann.page.locator('.du-people button').filter({ hasText: ben.handle }).click()
  await ann.on('button', `Challenge ${ben.handle}`).click()
  await ann.says('Ann asked', /Waiting for/)
  const id = (await ann.page.evaluate(() => location.hash)).split('/').pop()
  await ben.open('#/activity')
  await ben.on('link', /challenged you/).first().click()
  await ben.on('button', 'Accept').click()
  await ben.says('Ben accepted', /leads by 0\.600/)
  await ann.says('and Ann sees it', /You lead by 0\.600/)
  const quick = await share(ben, -0.9, 3, track)
  await ann.says('a quicker lap of his, on her open page', /leads by 0\.900/)
  // She follows him, so she may still see it; it counts no more.
  await ann.ask('social/follow', ben.handle)
  await ben.ask('social/setVisibility', quick.id, 'followers')
  await ann.says('for his followers only now, of whom she is one', /You lead by 0\.600/)
  await ben.ask('social/setVisibility', quick.id, 'public')
  await ann.says('open again', /leads by 0\.900/)
  await ben.ask('social/remove', quick.id)
  await ann.says('taken away again', /You lead by 0\.600/)
  await share(ben, 0.12, 3, track)
  await ann.says('too near for GPS, and how far ahead is ahead', /By the clock .* 0\.120 s.*GPS can’t tell under 0\.\d\d/)
  await ann.shot('level'); await ben.open(`#/duel/${id}`); await ben.says('to him as well', /By the clock .* 0\.120 s/); await ben.shot('level')
  await db(`UPDATE duels SET asked_at = asked_at - ${8 * DAY}, answered_at = answered_at - ${8 * DAY}, ends_at = ends_at - ${8 * DAY} WHERE id = '${id}'`)
  await db(`UPDATE laps SET created_at = created_at - ${2 * DAY}, open_at = open_at - ${2 * DAY} WHERE track_id = '${track.id}'`)
  for (const p of [ann, ben]) {
    await p.open(`#/duel/${id}`)
    await p.says('over: a draw', /A draw: 0\.120 s apart/)
    const score = p.page.locator('.du-against b'); await score.waitFor()
    ok(`and the two of them have one drawn, and none won: ${await score.innerText()}`, /^1\s*drawn$/.test(await score.innerText()))
    await p.shot('draw')
    await p.open('#/duels')
    await p.page.locator('.du-card').first().waitFor()
    ok('the list opens where theirs is', /^Finished/.test(await p.page.locator('.du-list [aria-checked=true]').innerText()))
    await p.shot('list')
  }
  for (const p of [ann, ben]) await p.ask('more/account/close', p.handle, true)
} catch (e) { ok(`broke off: ${e.message.split('\n').slice(0, 3).join(' ')}`, false) }
ok(`no error on either page ${errors.join('; ')}`, !errors.length)
await browser.close()
process.exit(bad ? 1 : 0)
