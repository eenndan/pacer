// WEB-192, by hand, on recordings of your own: the comparison video of laps from two recordings, as a person makes one. Opens the
// recording in the installed Chrome, loads the other as its reference, compares, reads the size-and-time line and exports, then sets
// what came out against what was said. Files are only read. The browser's profile (the export's temporary file is in it) and the film
// are in a temp directory, taken away at the end; --keep DIR keeps the film in DIR. Prints counts, sizes and times only: nothing that
// shows where or when a recording was made.
//
//   npm run build && node scripts/compare-real.mjs [--ffprobe BIN] [--keep DIR] FILE.MP4 [FILE2.MP4 ...] --ref OTHER.MP4 [OTHER2.MP4 ...]

import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'

const mine = [], theirs = []
let ffprobe = 'ffprobe', keep = null, to = mine
for (let a = process.argv.slice(2), i = 0; i < a.length; i++) {
  if (a[i] === '--ref') to = theirs
  else if (a[i] === '--ffprobe') ffprobe = a[++i]
  else if (a[i] === '--keep') keep = resolve(a[++i])
  else to.push(resolve(a[i]))
}
if (!mine.length || !theirs.length) {
  console.error('usage: node scripts/compare-real.mjs [--ffprobe BIN] [--keep DIR] FILE.MP4 ... --ref OTHER.MP4 ...')
  process.exit(2)
}
const tmp = mkdtempSync(join(tmpdir(), 'pacer-compare-real-'))
const server = await preview({ root: fileURLToPath(new URL('..', import.meta.url)), preview: { port: 4190, strictPort: false, host: '127.0.0.1' }, logLevel: 'error' })
const base = server.resolvedUrls.local[0], origin = new URL(base).origin
let ctx = null, ok = false
try {
  ctx = await chromium.launchPersistentContext(join(tmp, 'profile'), { channel: 'chrome', viewport: { width: 1400, height: 900 }, acceptDownloads: true })
  await ctx.addInitScript(() => { delete window.showSaveFilePicker }) // a download instead: a native dialog cannot be driven
  const page = await ctx.newPage(), out = []
  page.setDefaultTimeout(180000)
  page.on('request', (r) => { if (!/^(blob|data):/.test(r.url()) && new URL(r.url()).origin !== origin) out.push(1) })
  await page.goto(base)
  await page.setInputFiles('#file', mine)
  await page.waitForSelector('section.laps tbody tr')
  console.log(`opened: ${await page.$$eval('section.laps tbody tr:not(.invalid)', (r) => r.length)} laps`)
  await page.click('.ref-panel > summary')
  const [ask] = await Promise.all([page.waitForEvent('filechooser'), page.click('text=Load reference recording…')])
  await ask.setFiles(theirs)
  await page.waitForFunction(() => document.querySelector('.ref-chip') || (document.querySelector('.ref-said')?.textContent && !/^Loading/.test(document.querySelector('.ref-said').textContent)))
  if (!(await page.$('.ref-chip'))) throw new Error('the reference was refused (the page says why; not printed: it may name the place)')
  await page.click('text=Compare vs reference recording')
  if (!(await page.$('.export details[open]'))) await page.click('.export summary')
  await page.waitForSelector('[data-compare=cost]')
  console.log(`said before:  ${await page.textContent('[data-compare=cost]')}`)
  const t0 = Date.now()
  const down = page.waitForEvent('download', { timeout: 3600000 }), failed = page.waitForSelector('[data-export=error]', { timeout: 3600000 }).then(() => null, () => null)
  const line = page.waitForEvent('console', { predicate: (c) => c.text().startsWith('[export]'), timeout: 3600000 }).catch(() => null)
  await page.click('.export .more-body button:has-text("Export comparison video")')
  const d = await Promise.race([down, failed])
  if (!d) throw new Error(await page.textContent('[data-export=error] [role=alert]'))
  const film = await d.path(), mb = statSync(film).size / 1e6
  console.log(`came to:      ${mb.toFixed(0)} MB in ${((Date.now() - t0) / 1000).toFixed(0)} s; ${(await line)?.text() ?? ''}`)
  console.log(`says now:     ${await page.textContent('[data-compare=cost]').catch(() => '')}`)
  try {
    const s = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_streams', '-of', 'json', film], { encoding: 'utf8' })).streams
    for (const x of s) console.log(`${x.codec_type}: ${x.codec_name}${x.width ? ` ${x.width}×${x.height}` : ''}, ${Number(x.duration).toFixed(2)} s, ${x.nb_frames} frames`)
  } catch (e) { console.log(`not read back: ${e.code === 'ENOENT' ? 'no ffprobe (--ffprobe BIN)' : e.message.split('\n')[0]}`) }
  if (keep) { mkdirSync(keep, { recursive: true }); copyFileSync(film, join(keep, 'comparison.mp4')); console.log(`kept: ${join(keep, 'comparison.mp4')}`) }
  console.log(`requests beyond the page's origin: ${out.length}`)
  ok = !out.length
} catch (e) {
  console.error(`FAIL ${e.message.split('\n')[0]}`)
} finally {
  await ctx?.close()
  await server.close()
  rmSync(tmp, { recursive: true, force: true })
}
process.exit(ok ? 0 : 1)
