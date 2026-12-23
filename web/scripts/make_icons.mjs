// The installed app's icons (WEB-127), drawn from the page's own mark (index.html's .brand): public/icons/*.png, committed. Run it
// again only when the mark changes: node scripts/make_icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const out = join(new URL('..', import.meta.url).pathname, 'public/icons')
const line = (d, c, w = 3) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
const MARK = line('M7 23a10 10 0 1 1 18 0', '#ffb21e') + line('M16 19l5-7', '#dde1e8')
const svg = (inside, { r = 7, scale = 1 } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="${r}" fill="#15181e"/><g transform="translate(16 16) scale(${scale}) translate(-16 -16)">${inside}</g></svg>`
const icons = {
  'icon-192': [192, svg(MARK)],
  'icon-512': [512, svg(MARK)],
  // A mask may leave only the middle 80 %: the mark stays inside it, the ground goes to the edge.
  'maskable-512': [512, svg(MARK, { r: 0, scale: 0.8 })],
  'icon-180': [180, svg(MARK, { r: 0, scale: 0.9 })],
  'analyse-96': [96, svg(line('M16 20V8m0 0l-5 5M16 8l5 5M7 19v3a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-3', '#ffb21e', 2.6))],
  'library-96': [96, svg(line('M7 10h2M7 16h2M7 22h2', '#ffb21e') + line('M13.500 10H25M13.500 16H25M13.500 22H25', '#dde1e8'))],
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
