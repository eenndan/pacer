// What the walks of `npm run smoke` have in common (walks/*.mjs): how they were asked for, a phone, the recording, and what several of them do or look for.

import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
/** An option with its value, taken out of what was typed. */
export const after = (k, none) => { const i = args.indexOf(k); return i < 0 ? none : args.splice(i, 2)[1] }
export const web = fileURLToPath(new URL('..', import.meta.url)), dist = after('--dist', join(web, 'dist')), engine = after('--browser', 'chrome'), show = args.includes('--show')
export { args }   // what is left of it once every option with a value has been taken
export const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
export const RECORDING = ['GX019001.MP4', 'GX029001.MP4'].map((n) => join(web, 'src/demux/fixtures', n))   // two chapters of a made-up GoPro
export const expect = (ok, why) => { if (!ok) throw new Error(why) }
/** What was saved last, a few MB at a time: a lap file has its video in it where that was made by then, and 26 MB as one list of numbers was more than
 *  the browser hands over ("Execution context was destroyed", WEB-321). */
export const savedFile = async (page) => {
  const parts = []
  for (let at = 0; ; at += 4e6) {
    const part = await page.evaluate(async (at) => {
      const f = await (await (await navigator.storage.getDirectory()).getFileHandle(window.__saved)).getFile(), r = new FileReader()
      return at >= f.size ? null : new Promise((ok, no) => { r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error); r.readAsDataURL(f.slice(at, at + 4e6)) })
    }, at)
    if (part === null) return Buffer.concat(parts)
    parts.push(Buffer.from(part, 'base64'))
  }
}
export const until = async (page, f, why, arg, ms = 20_000) => { await page.waitForFunction(f, arg, { timeout: ms, polling: 100 }).catch((e) => { throw new Error(`${why} (${e.message.split('\n')[0]})`) }) }
/** Where it comes to rest, not where it is after so many ms: with no graphics chip a sheet had not begun to move by then (SRV-77). */
export const rest = (el) => el.evaluate((e) => Promise.all(document.getAnimations().filter((a) => a.effect.target.contains(e) && a.effect.getComputedTiming().iterations < 9).map((a) => a.finished.catch(() => {}))))
export const demo = async ({ go, on }) => {
  await go('#/analyse')
  await on('button', 'Try the demo').click()
  await on('button', 'Open analysis').click()
  await on('group', 'Session summary').waitFor()
}
/** A friend's files: Dan's laps of the recording, each as he sends it from a browser of his own. `take`: one dropped on a page. */
export const take = (p, bytes, name) => p.evaluate(({ bytes, name }) => { const t = new DataTransfer(); t.items.add(new File([new Uint8Array(bytes)], name)); dispatchEvent(new DragEvent('drop', { dataTransfer: t, bubbles: true, cancelable: true })) }, { bytes, name })
export const dansFiles = async (ctx, url, pairs) => {
  const recording = async (p) => { await p.locator('input[type=file]').first().setInputFiles(RECORDING); await p.getByRole('button', { name: 'Open analysis' }).click({ timeout: 40_000 }); await p.getByRole('grid', { name: 'Laps' }).waitFor() }
  const other = await ctx.browser().newContext(), files = []
  try {
    const p = await other.newPage()
    p.setDefaultTimeout(20_000)
    await p.addInitScript(() => { window.showSaveFilePicker = async (o) => (await navigator.storage.getDirectory()).getFileHandle(window.__saved = o.suggestedName, { create: true }) })
    await p.goto(new URL('#/analyse', url).href)
    await recording(p)
    await p.getByRole('group', { name: 'Do laps begin there?' }).getByRole('button', { name: 'Yes' }).click()
    await p.getByRole('textbox', { name: 'Track name' }).fill('Harbour Loop')
    await p.getByRole('button', { name: 'Save', exact: true }).click()
    await p.locator('.track-name', { hasText: 'Harbour Loop' }).waitFor()
    for (const [a, b] of pairs) {
      await p.evaluate((h) => { location.hash = h }, `#/compare/open-${a}/open-${b}`)
      await p.getByRole('button', { name: 'Send to a friend' }).click()
      const box = p.getByRole('dialog'), name = p.getByRole('textbox', { name: 'Your name' })
      await box.getByRole('button', { name: 'Next' }).click()
      await p.getByRole('textbox', { name: /^(Your name|A note)$/ }).first().waitFor()
      if (await name.count()) { await name.fill('Dan'); await p.getByRole('button', { name: 'Continue' }).click() }
      await box.getByRole('button', { name: /^Save file/ }).click()
      await box.getByRole('button', { name: 'Done' }).click()
      files.push(await p.evaluate(async () => [...new Uint8Array(await (await (await (await navigator.storage.getDirectory()).getFileHandle(window.__saved)).getFile()).arrayBuffer())]))
    }
  } finally { await other.close() }
  return files
}
/** The film in `video` moves by itself. */
export const plays = (page, n = 1) => until(page, (n) => [...document.querySelectorAll('video')].filter((v) => { const was = v.__was; v.__was = v.currentTime; return !v.paused && was !== undefined && v.currentTime !== was }).length >= n, `${n} video(s) do not play`, n)
// A made-up voice: no walk asks for a microphone. It is held on to, or it falls silent when the browser clears up. __no: refused, by its name; __full:
// there is no room for a sound. __beep(): a tone of 3 kHz in it. __jam: the page hears of its start so many ms late.
export const voice = (page) => page.addInitScript(() => {
  // On the prototype: WebKit makes `navigator.mediaDevices` anew, and what was put on it is gone.
  if (typeof MediaDevices !== 'undefined') MediaDevices.prototype.getUserMedia = async () => { if (window.__no) throw new DOMException('', window.__no); const c = new AudioContext(), o = c.createOscillator(), d = c.createMediaStreamDestination(); o.connect(d); o.start(); window.__voice = [c, o, d]; return d.stream }
  // A beep in it, a fifth of a second: where it is found in the recording is when it was, by the sound's own clock.
  window.__beep = () => { const [c, , d] = window.__voice, o = c.createOscillator(); o.frequency.value = 3000; o.connect(d); o.start(); o.stop(c.currentTime + 0.2) }
  // __jam: for so long nothing is heard on the page as the recording begins (the one whose start is waited for, not those that only try a kind), as on a busy phone; the sound goes on.
  if (typeof MediaRecorder !== 'undefined') { const { start } = MediaRecorder.prototype; MediaRecorder.prototype.start = function (...a) { start.apply(this, a); if (this.onstart) for (const end = performance.now() + (window.__jam ?? 0); performance.now() < end;); } }
  const { warn } = console
  console.warn = (...a) => { if (a[0] === '[talk] its sound:') window.__why = a[1]; warn(...a) }
  const { put } = IDBObjectStore.prototype
  IDBObjectStore.prototype.put = function (v, ...r) { if (window.__full && v?.v?.bytes) throw new DOMException('', 'QuotaExceededError'); return put.call(this, v, ...r) }
})
