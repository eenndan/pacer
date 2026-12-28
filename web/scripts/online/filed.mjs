// Whoever only a lap file names (SRV-20), on the pages their lap stands on: the name, "From a file", and no way to a driver of that name, who has an account since.
// PACER_SERVER=http://localhost:8787 node scripts/online/filed.mjs [folder for pictures]
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', shots = process.argv[2], salt = Math.random().toString(36).slice(2, 8), named = `fp_${salt}`, NAME = 'Fay Filed'
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'CF-Connecting-IP': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}` } })
page.setDefaultTimeout(20_000)
const errors = []
page.on('pageerror', (e) => errors.push(String(e.stack).split('\n').slice(0, 4).join(' ')))
const ask = (path, ...args) => page.evaluate(async ([p, a]) => { const r = await (await fetch(`/api/${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(a.map((v, i) => [i, v]))) })).json(); if (r.error) throw new Error(`${p}: ${r.error.message}`); return r.value }, [path, args])
try {
  await page.goto(`${BASE}/#/`)
  await ask('more/account/local', named)   // the account of that very handle
  await ask('more/account/local', `fk_${salt}`)
  const like = (await ask('social/feed')).items.find((p) => !p.trace.logger && !p.session), { track } = await ask('social/track', like.track.id)
  const { post } = await ask('social/importPost', { author: { handle: named, name: NAME, avatarSeed: 40 }, track: { name: track.name, country: track.country, lengthM: track.lengthM, outline: track.outline }, lapTimeS: like.lapTimeS, sharedAt: Date.now() - 1000,
    vehicleClass: like.vehicleClass, conditions: like.conditions, caption: 'Out of a file', visibility: 'public', sectorsS: like.sectorsS, trace: like.trace })
  const look = async (what, hash, more = async () => {}, says = true, there = true) => {
    await page.goto(`${BASE}/${hash}`)
    await page.reload()
    if (there) await page.getByText(NAME).first().waitFor()
    await page.waitForTimeout(1500)
    await more()
    const got = await page.evaluate(([n, name]) => ({ links: [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).filter((h) => h.includes(n) || /undefined|~|%7E/i.test(h)), says: document.body.innerText.includes('From a file'),
      acts: [...document.querySelectorAll('button, a[href]')].map((b) => b.getAttribute('aria-label') ?? b.textContent).filter((t) => (/^(Follow|Message|Mute)/.test(t) && t.includes(name)) || /@~/.test(t)), tilde: document.body.innerText.includes('~' + n) }), [named, NAME])
    if (shots) await page.screenshot({ path: `${shots}/${what.replace(/\W+/g, '-')}.png` })
    ok(`${what}${got.links.length || got.acts.length || got.tilde ? ` ${JSON.stringify(got)}` : ''}`, !got.links.length && !got.acts.length && !got.tilde && (!says || got.says))
  }
  await look('the feed', '#/')
  await look('what is more about it there', '#/', async () => {
    await page.getByRole('button', { name: `More about ${NAME}'s post` }).first().click()
    await page.locator('dialog.k-sheet').getByText('Copy link').waitFor()
    ok('no muting there', !(await page.getByText('Mute, block or report').count()))
  })
  await look('its page', `#/lap/${post.id}`)
  ok('Follow is not offered there', !(await page.locator('.lp-driver button').count()))
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.locator('dialog.k-sheet[open]').first().waitFor()
  ok('its keeper may delete it, and there is nobody to mute', (await page.locator('dialog.k-sheet[open]').getByText(/Delete|Remove/).count()) > 0 && !(await page.getByText('Mute, block or report').count()))
  // Whoever drove it is somebody: "Sample" stood under every other driver's name for a day, as the word was taken off by a line that had changed (SRV-101).
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto(`${BASE}/#/lap/${like.id}`)
    await page.locator('.lp-driver time').waitFor()
    ok(`another's lap is no sample, ${width} wide`, !/sample/i.test(await page.locator('.lp-driver').innerText()))
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await look('watching it', `#/watch/${post.id}`)
  await look('its track', `#/track/${track.id}`, undefined, false, false)
  await look('Compare', `#/compare/${post.id}/${like.id}`, undefined, false)
  await page.setViewportSize({ width: 1280, height: 900 })
  await look('its page, wide', `#/lap/${post.id}`)
  await look('the feed, wide', '#/')
  await page.goto(`${BASE}/#/messages`)
  await page.reload()
  await page.waitForTimeout(1500)
  ok('nobody to write to', !(await page.getByText(NAME).count()))
  await page.goto(`${BASE}/#/u/${named}`)
  await page.reload()
  await page.getByText(`@${named}`).first().waitFor()
  await page.waitForTimeout(1000)
  ok('the page of the account has nothing of it', !(await page.getByText(NAME).count()))
  await ask('social/remove', post.id)
} catch (e) { ok(String(e).split('\n')[0], false); if (shots) await page.screenshot({ path: `${shots}/broken.png` }) }
ok(`no page broke${errors.length ? `: ${errors[0]}` : ''}`, !errors.length)
await browser.close()
process.exit(bad ? 1 : 0)
