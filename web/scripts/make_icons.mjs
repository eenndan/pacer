// The installed app's icons (WEB-127), drawn from the page's own mark (index.html's .target > svg): public/icons/*.png, committed. Run it
// again only when the mark changes: node scripts/make_icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const out = join(fileURLToPath(new URL('..', import.meta.url)), 'public/icons')
const line = (d, c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
// A little smaller than in the page and in the middle of its ground.
const MARK = `<g transform="translate(16 16) scale(.78) translate(-16.5 -16)">${line('M8 27V12a7 7 0 0 1 7-7h3a7 7 0 0 1 0 14h-5', 'url(#h)', 4.5)}<circle cx="13" cy="19" r="3.4" fill="#fff"/></g>`
const HEAT = '<defs><linearGradient id="h" x1="0" y1="1" x2="1" y2="0"><stop stop-color="#f0341a"/><stop offset=".45" stop-color="#ff5a1f"/><stop offset="1" stop-color="#ffb21e"/></linearGradient><radialGradient id="g" cx=".5" cy="1" r="1"><stop stop-color="#3a1a0a"/><stop offset=".7" stop-color="#0b0b0d"/></radialGradient></defs>'
const svg = (inside, { r = 7.2, scale = 1 } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${HEAT}<rect width="32" height="32" rx="${r}" fill="url(#g)"/><g transform="translate(16 16) scale(${scale}) translate(-16 -16)">${inside}</g></svg>`
const icons = {
  'icon-192': [192, svg(MARK)],
  'icon-512': [512, svg(MARK)],
  // A mask may leave only the middle 80 %: the mark stays inside it, the ground goes to the edge.
  'maskable-512': [512, svg(MARK, { r: 0, scale: 0.84 })],
  'icon-180': [180, svg(MARK, { r: 0, scale: 0.94 })],
  'analyse-96': [96, svg(line('M16 20V8m0 0l-5 5M16 8l5 5M7 19v3a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-3', 'url(#h)', 2.6))],
  'library-96': [96, svg(line('M7 10h2M7 16h2M7 22h2', '#ffb21e', 3) + line('M13.500 10H25M13.500 16H25M13.500 22H25', '#f5f5f7', 3))],
}
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage()
for (const [name, [px, s]] of Object.entries(icons)) {
  await page.setViewportSize({ width: px, height: px })
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${px}px;height:${px}px}</style>${s}`)
  writeFileSync(join(out, `${name}.png`), await page.screenshot({ omitBackground: true }))
}
await browser.close()
