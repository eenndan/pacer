// Text follows the browser's default size (WEB-278, text-plugin.mjs): every stylesheet as it is built, worked out at a default of 16 px, says what its
// source says; at 32 px every size of text is larger, and no text is left behind in px.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { textCss, textJs } from './text-plugin.mjs'

const web = fileURLToPath(new URL('..', import.meta.url)), wrong = []
const files = readdirSync(join(web, 'src'), { recursive: true }).filter((f) => f.endsWith('.css')).map((f) => join('src', f)).concat('index.html')
/** rem as px at a default of `root`, and a sum of two worked out. */
const at = (css, root) => css.replace(/(\d*\.?\d+)rem\b/g, (_, n) => `${+(n * root).toFixed(3)}px`).replace(/calc\((-?[\d.]+)px \+ ([\d.]+)px\)/g, (_, a, b) => `${+(+a + +b).toFixed(3)}px`)
const plain = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, '')).replace(/(\d*\.?\d+)(px|rem)\b/g, (_, n, u) => (u === 'px' ? `${+n}px` : `${+(n * 16).toFixed(3)}px`))
let sizes = 0
for (const f of files) {
  const text = readFileSync(join(web, f), 'utf8'), css = f === 'index.html' ? /<style>([\s\S]*?)<\/style>/.exec(text)[1] : text, now = textCss(css)
  const a = plain(css).split('\n'), b = plain(at(now, 16)).split('\n')
  a.forEach((l, i) => { if (l !== b[i]) wrong.push(`${f}:${i + 1} is not at 16 px what it was`) })
  for (const [, v] of now.matchAll(/(?:font-size|line-height|--t-[a-z]+)\s*:\s*([^;}]+)/g)) {
    sizes++
    const px = v.replace(/calc\([^()]*rem\)/g, '')
    if (/[1-9]\d*px/.test(px)) wrong.push(`${f}: ${v} does not follow`)
  }
}
const same = (is, want) => { if (is !== want) wrong.push(`${is}\n      for ${want}`) }
same(textCss('a { font-size: 14px; height: 14px }'), 'a { font-size: .875rem; height: 14px }')
same(textCss('a{font:700 12px/18px var(--font)}'), 'a{font:700 .75rem/1.125rem var(--font)}')
same(textCss('a { font-size: 40px; line-height: 44px }'), 'a { font-size: calc(20px + 1.25rem); line-height: calc(16px + 1.75rem) }')
same(textCss('a { font-size: 12PX }'), 'a { font-size: 12PX }')
same(textCss('@media (max-width: 767px) { a { width: 767px } }'), '@media (max-width: 47.9375rem) { a { width: 767px } }')
same(textCss('@media (max-height: 520px) { a { top: 0 } }'), '@media (max-height: 520px) { a { top: 0 } }')
same(textJs("matchMedia('(max-width: 767px)').matches && '767px'"), "matchMedia('(max-width: 47.9375rem)').matches && '767px'")
if (wrong.length) { console.error(wrong.map((w) => `FAIL  ${w}`).join('\n')); process.exit(1) }
console.log(`ok    ${sizes} sizes of text in ${files.length} stylesheets follow the browser's default, and are at 16 px what the sources say`)
