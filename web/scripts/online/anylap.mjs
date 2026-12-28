// A lap is found where one sends it, however old it is, and three go at once (SRV-101; docs/walks/2026-12-28-any-lap.md): "No lap like that" was said of a track's record, for the sixty newest alone were looked through.
// PACER_SERVER=http://localhost:8787 npx tsx scripts/online/anylap.mjs [folder for pictures]
import { chromium } from 'playwright'
import { as, sampleDrive } from '../../../server/scripts/client.mjs'

const BASE = process.env.PACER_SERVER ??= 'http://localhost:8787', shots = process.argv[2], run = Math.random().toString(36).slice(2, 7), given = await sampleDrive()
let bad = 0
const ok = (what, is, saw = '') => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}${is ? '' : `: ${saw}`}`) }, line = async (what, f) => { try { const r = await f(); ok(what, r === true || r === undefined, r) } catch (e) { ok(what, false, e.message.split('\n').slice(0, 5).join(' ')) } }
const at = `${BASE}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid
const db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(JSON.stringify(a.errors)) }
const [ann, dan, eve, coach] = await Promise.all(['ann', 'dan', 'eve', 'coach'].map((x) => as(`${x}_${run}`)))
const lap = (who, f, track) => who.ask('social/share', { track, lapTimeS: Math.round(given.lapTimeS * f * 1000) / 1000, trace: { ...given.trace, t: given.trace.t.map((x) => Math.round(x * f * 1000) / 1000), speed: given.trace.speed.map((v) => v / f), minSpeed: given.trace.minSpeed / f, maxSpeed: given.trace.maxSpeed / f }, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'public' })
const record = await lap(dan, 1.02, { name: `Farfield ${run}` }), second = await lap(eve, 1.05, { id: record.track.id }), third = await lap(ann, 1.08, { id: record.track.id }), other = await lap(dan, 1.2, { name: `Elsewhere ${run}` })
await db(`UPDATE laps SET created_at = ${Date.now() - 300 * 864e5} WHERE id IN ('${record.id}', '${second.id}', '${third.id}', '${other.id}')`)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] })
try {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), [name, value] = coach.cookie().split('=')
  await c.addCookies([{ name, value, url: BASE }])
  const page = await c.newPage(); page.setDefaultTimeout(10_000)
  const shot = (x) => shots && page.screenshot({ path: `${shots}/anylap-${x}.png` }), sheet = page.getByRole('dialog', { name: 'Attach' }), rows = sheet.locator('.ap-list button.lr'), field = sheet.getByRole('searchbox', { name: 'Find a lap' }), time = (p) => p.lapTimeS.toFixed(3).slice(-6)
  const first = async (words, p) => { await field.fill(words); await rows.filter({ hasText: time(p) }).first().waitFor(); const t = (await rows.first().innerText()).replace(/\s/g, ''); return t.includes(time(p)) || t }
  await page.goto(`${BASE}/#/u/ann_${run}`)
  await page.getByRole('main').getByRole('button', { name: 'Message' }).or(page.getByRole('main').getByRole('link', { name: 'Message' })).first().click()
  const open = async () => { await page.getByRole('button', { name: 'Attach a lap or a comparison' }).click(); await sheet.waitFor(); await sheet.getByRole('button', { name: 'Find' }).or(sheet.getByRole('radio', { name: 'Find' })).or(sheet.getByRole('tab', { name: 'Find' })).first().click() }
  await open()
  await line('the record of a track, by the track’s name, first of its laps', () => first(`Farfield ${run}`, record))
  await line('...and asked for as "record"', () => first(`Farfield ${run} record`, record))
  await line('...and it says that it is', async () => /Record/.test(await rows.first().innerText()) || rows.first().innerText())
  await shot('record')
  await line('a driver’s lap', () => first(`eve_${run}`, second))
  await line('a driver’s laps at one’s own track before all others', async () => {
    await coach.ask('social/updateMe', { handle: `coach_${run}`, name: `coach_${run}`, homeTrackId: record.track.id })
    await db(`UPDATE laps SET created_at = created_at + 864e5 WHERE id = '${other.id}'`)
    await page.reload(); await open(); return await first(`dan_${run}`, record)
  })
  await line('a driver’s lap there, by both names', async () => { await field.fill(`ann_${run} Farfield`); await rows.filter({ hasText: time(third) }).first().waitFor(); return await rows.count() === 1 || `${await rows.count()} laps` })
  await line('what is nowhere is said to be nowhere', async () => { await field.fill(`Nowhere ${run} at all`); await sheet.getByText('No lap like that').waitFor() })
  await line('three of one track go together', async () => {
    await first(`Farfield ${run}`, record)
    for (const p of [record, second, third]) await rows.filter({ hasText: time(p) }).first().click()
    await sheet.getByText('3 laps, compared').waitFor(); await shot('three')
    await sheet.getByRole('button', { name: 'Attach all 3' }).click(); await sheet.waitFor({ state: 'detached' })
    await page.getByRole('button', { name: 'Send', exact: true }).last().click()
    const card = page.locator(`a[href*="${third.id}"][href*="${record.id}"], a[href*="${record.id}"]`).last()
    await card.waitFor(); await shot('sent')
    const says = (await page.locator('.cc').last().innerText()).replace(/\s+/g, ' ')
    if (!/3 laps at/.test(says) || ![record, second, third].every((p) => says.replace(/ /g, '').includes(time(p)))) return `the card has ${says}`
    const got = (await (async () => { const t = (await ann.ask('community/messages/threads')).items.find((x) => x.people.some((u) => u.handle === `coach_${run}`)); return t?.last?.attach?.ref })())
    return (got?.kind === 'compare' && [got.b, got.a, ...(got.more ?? [])].join() === [record.id, second.id, third.id].join()) || JSON.stringify(got)
  })
  await line('a second one goes with the first that was attached', async () => {
    await open(); await first(`Farfield ${run}`, record); await rows.first().click(); await sheet.getByRole('button', { name: 'Attach lap' }).click(); await sheet.waitFor({ state: 'detached' })
    await page.waitForTimeout(800); await open(); await sheet.getByText('Attached already. Tick another to add it.').waitFor()
    await first(`Farfield ${run}`, record); await rows.filter({ hasText: time(second) }).first().click()
    await sheet.getByRole('button', { name: 'Attach both' }).click(); await sheet.waitFor({ state: 'detached' })
    await page.getByRole('button', { name: 'Send', exact: true }).last().click(); await page.waitForTimeout(1500)
  })
  await line('of two tracks they do not go together, and it says so', async () => {
    await open(); await field.fill(`dan_${run}`); await rows.nth(1).waitFor(); await rows.nth(0).click(); await rows.nth(1).click()
    await sheet.getByText('Laps of two tracks go one by one').waitFor(); return await sheet.getByRole('button', { name: 'Attach both' }).isDisabled()
  })
  await line('a third lap that they cannot see is said before it is sent', async () => {
    await page.keyboard.press('Escape'); await sheet.waitFor({ state: 'detached' })
    const mine = await lap(coach, 1.1, { id: record.track.id }), hidden = await coach.ask('social/share', { track: { id: record.track.id }, lapTimeS: given.lapTimeS, trace: given.trace, vehicleClass: 'Senior', conditions: 'Dry', caption: '', visibility: 'private' })
    await page.reload(); await open(); await sheet.getByRole('button', { name: 'My laps' }).or(sheet.getByRole('radio', { name: 'My laps' })).or(sheet.getByRole('tab', { name: 'My laps' })).first().click()
    for (const p of [mine, hidden]) await rows.filter({ hasText: time(p) }).first().click()
    await sheet.getByRole('button', { name: 'Find' }).or(sheet.getByRole('radio', { name: 'Find' })).or(sheet.getByRole('tab', { name: 'Find' })).first().click()
    await first(`dan_${run} Farfield`, record); await rows.first().click()
    await sheet.getByRole('button', { name: 'Attach all 3' }).click(); await sheet.waitFor({ state: 'detached' })
    await page.getByText("Can't open it: only you see your lap").waitFor()
  })
  if (bad) await shot('last')
} finally { await browser.close() }
process.exit(bad ? 1 : 0)
