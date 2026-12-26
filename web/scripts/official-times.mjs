// By hand (SRV-66): "Check against official times" as a driver does it, on made-up recordings whose truth is known; the results sheet is made of that truth.
//   <pixi python> scripts/make_line_film.py <dir>/good --laps 12 ; ... <dir>/poor --drift 5 --laps 14
//   node scripts/official-times.mjs <address of the page> <dir> <folder for pictures>
import { readdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const [BASE, dir, shots] = process.argv.slice(2)
if (!shots) { console.error('usage: node scripts/official-times.mjs <address> <recordings> <folder for pictures>'); process.exit(2) }
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] }), errors = []
const mm = (v) => `${Math.floor(v / 60)}:${(v % 60).toFixed(3).padStart(6, '0')}`
/** The moments, s of the film, at which the kart is at a place of the lap. */
function passes(kind, z) {
  const { length, step, ppm, along } = JSON.parse(readFileSync(`${dir}/${kind}/truth.json`, 'utf8')), out = []
  for (let i = 1; i < along.length; i++) { const k = Math.floor((along[i] - z) / length); if (k > Math.floor((along[i - 1] - z) / length)) out.push((i - 1 + (k * length + z - along[i - 1]) / (along[i] - along[i - 1])) * step * (1 + ppm * 1e-6)) }
  return out
}
for (const [kind, phone] of [['good', false], ['poor', true], ['poor', false]]) {
  const name = `${kind}-${phone ? 390 : 1440}`, ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, acceptDownloads: true }), page = await ctx.newPage()
  page.setDefaultTimeout(60_000)
  page.on('pageerror', (e) => errors.push(`${name} ${e.message}`)); page.on('console', (m) => { if (m.type() === 'error' || /\[official\]/.test(m.text())) errors.push(`${name} ${m.text().slice(0, 200)}`) })
  page.on('dialog', (d) => { errors.push(`${name}: a dialog`); void d.dismiss() })
  try {
    await page.goto(`${BASE}/#/analyse`)
    await page.locator('input[type=file]').first().setInputFiles(readdirSync(`${dir}/${kind}`).filter((f) => f.endsWith('.MP4')).map((f) => `${dir}/${kind}/${f}`))
    await page.getByRole('button', { name: 'Open analysis' }).click()
    if (phone) await page.getByRole('tab', { name: 'Laps' }).click()
    await page.getByRole('button', { name: 'More tools', exact: true }).filter({ visible: true }).click()
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await page.getByRole('switch', { name: /^Times from the film/ }).waitFor({ timeout: 300_000 })
    await page.waitForTimeout(800)
    const film = await page.evaluate(() => new Promise((res) => { const q = indexedDB.open('pacer'); q.onsuccess = () => { const a = q.result.transaction('sessions').objectStore('sessions').getAll(); a.onsuccess = () => { q.result.close(); res(a.result[0].byFilm) } } }))
    const { length, step, ppm, along } = JSON.parse(readFileSync(`${dir}/${kind}/truth.json`, 'utf8')), place = (m) => { const x = m / (1 + ppm * 1e-6) / step, i = Math.floor(x); return along[i] + (along[i + 1] - along[i]) * (x - i) }
    const z = film.at.filter((_, i) => film.sure[i]).map((m) => place(m) % length).sort((a, b) => a - b), mid = z[z.length >> 1], lapsAt = (at) => { const t = passes(kind, at % length); return t.slice(1).map((v, i) => v - t[i]) }, laps = lapsAt(mid)
    const entry = page.getByRole('button', { name: 'Check against official times' }), field = page.getByRole('textbox', { name: /Paste the lap times/ }), sheet = page.getByRole('dialog', { name: 'Check against official times' })
    await entry.scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await page.screenshot({ path: `${shots}/${name}-entry.png` })
    await entry.click(); await field.waitFor(); await page.getByText('Working out').waitFor({ state: 'detached' })
    const asked = []; page.on('request', (r) => asked.push(r.url()))
    const table = `Lap\tPos\tTime\tGap\tS1\tS2\n${laps.map((v, i) => `${i + 1}\t${1 + (i * 5) % 7}\t${mm(v)}\t+${(v - Math.min(...laps)).toFixed(3)}\t${(v * 0.41).toFixed(3)}\t${(v * 0.59).toFixed(3)}`).join('\n')}\nBest\t\t${mm(Math.min(...laps))}`
    await field.fill(table)
    await sheet.locator('.ofc-ways').first().waitFor()
    // Against the truth: each lap's figures as the page has them.
    await sheet.locator('summary').click()
    const rows = await sheet.locator('details tbody tr').evaluateAll((r) => r.map((x) => [...x.children].map((c) => c.textContent)))
    const off = rows.map((r) => Number(r[5].replace('−', '-'))).filter((v, i) => rows[i][5])
    ok(`${name}: ${rows.length} of ${laps.length} laps found, each beside its own time; by the film off by ${(1000 * Math.max(...off.map(Math.abs))).toFixed(0)} ms at most`, rows.length >= film.at.length - 2 && rows.every((r) => Math.abs(Number(r[2].split(':')[0]) * 60 + Number(r[2].split(':')[1]) - laps[Number(r[0]) - 1]) < 0.0006) && Math.max(...off.map(Math.abs)) < 0.07)
    const ways = await sheet.locator('.ofc-ways').first().locator('tbody tr').allInnerTexts()
    ok(`${name}: ${ways.map((w) => w.replace(/\s+/g, ' ')).join(' | ')}`, ways.length === 3)
    await page.waitForTimeout(300); await page.screenshot({ path: `${shots}/${name}-laid.png` })
    await sheet.getByRole('button', { name: 'Save the figures' }).scrollIntoViewIfNeeded(); await page.screenshot({ path: `${shots}/${name}-foot.png` })
    const saved = page.waitForEvent('download'); await sheet.getByRole('button', { name: 'Save the figures' }).click()
    const file = await saved, note = readFileSync(await file.path(), 'utf8')
    if (!phone) console.log(note)
    ok(`${name}: what is saved has figures alone`, file.suggestedFilename() === 'pacer-timing-check.txt' && !laps.some((v) => note.includes(v.toFixed(3)) || note.includes(mm(v))) && !/20\d\d|GX0|\.MP4|[^\x20-\x7e\n]/.test(note))
    const says = async (what, text, want) => { await field.fill(''); await sheet.locator('.ofc [aria-live] > *').first().waitFor({ state: 'detached' }); await field.fill(text); const is = await sheet.getByText(want).first().waitFor({ timeout: 10_000 }).then(() => true, () => false); ok(`${name}: ${what}`, is && !(await sheet.locator('.ofc-ways').count())) }
    await says('of another session: not laid', laps.map((_, i) => mm(laps[(i * 5 + 3) % laps.length] + 0.21 * ((i * 7) % 5) - 0.4)).join('\n'), 'nothing is compared')
    await says('markup is text', '<img src=x onerror=alert(1)><script>alert(2)</script>', 'No lap times found')
    await says('sorted by time', [...laps].sort((a, b) => a - b).map(mm).join('\n'), 'the order they were driven in is lost')
    if (kind === 'poor') { await field.fill(lapsAt(mid + 0.4 * length).map(mm).join('\n')); await page.waitForTimeout(1200); const t = await sheet.locator('.ofc [aria-live]').innerText(); ok(`${name}: timed elsewhere on the lap: ${t.slice(0, 90).replace(/\n/g, ' ')}`, /taken there|nothing is compared/.test(t)) }
    ok(`${name}: nothing was asked of any address (${asked.length})`, !asked.some((u) => !u.startsWith('blob:')))
    ok(`${name}: no side to side`, await page.evaluate(() => { const b = document.querySelector('.k-sheet-body'); return b.scrollWidth <= b.clientWidth }))
  } catch (e) { ok(`${name}: ${String(e).split('\n').slice(0, 3).join(' ')}`, false); await page.screenshot({ path: `${shots}/${name}-fail.png` }) }
  await ctx.close()
}
ok(`no error${errors.length ? `: ${[...new Set(errors)].slice(0, 6).join('\n       ')}` : ''}`, !errors.length)
await browser.close()
process.exit(bad ? 1 : 0)
