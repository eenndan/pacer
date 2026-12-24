// Text as large as the person asked their browser for (WEB-278). The sources say every text size in px, as it is at the usual default of 16 px; this
// says it in rem, the one unit that follows the browser's default, in the dev server and in the build. At 16 px nothing is moved by it.
//
//   font-size, font, line-height, --t-*   Npx → rem. Above BIG a title grows by as many px as text of BIG does, not twofold: it is easy to read already.
//   @media, @container                    a width in px → rem: twice the text in the same window is half the room, so it gets the layout of a
//                                         narrower one. The same in a script, for a string that is a query: '(max-width: 767px)'. A height stays: it
//                                         tells a phone that lies from one that stands.
//
// What a line has no room for at a larger default is not cut: src/kit/bigText.css, asked for only then (main.ts), begins with a rule for every one in the
// app that cuts text with an ellipsis (it wraps) or after some lines (twice as many), or gives a box a height and its text a size (it grows with the text,
// a round one both ways), written here out of all the sheets (`uncut`), so none is forgotten.
//
// A size that must stay as it is, whatever the default: 12PX. A box that holds one line of text grows with --up (index.html), 0 px at 16.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const BIG = { font: 20, line: 28 }

const n = (v) => String(+v.toFixed(5)).replace(/^0\./, '.')
const size = (big) => (_, px) => (+px <= big ? `${n(px / 16)}rem` : `calc(${n(px - big)}px + ${n(big / 16)}rem)`)
const PX = /(?<![\w.#-])(\d*\.?\d+)px\b/g, rem = (s) => s.replace(/(-width\s*:\s*)(\d*\.?\d+)px\b/g, (_, what, px) => `${what}${n(px / 16)}rem`)
/** `16px/24px var(--font)`: a size and, behind a slash, its line. */
const both = (v) => v.replace(/^([^/]*)(\/\s*[^\s]+)?/, (_, font, line = '') => font.replace(PX, size(BIG.font)) + line.replace(PX, size(BIG.line)))

export function textCss(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ''))
    .replace(/(?<=[{;\s])(font-size|font|line-height|--t-[a-z]+)(\s*:\s*)([^;}]+)/g, (_, what, is, v) => what + is + (what === 'line-height' ? v.replace(PX, size(BIG.line)) : both(v)))
    .replace(/@(?:media|container)[^{]+/g, rem)
}
/** Queries in a script. A page that is saved as a file (analysis/, export/) has its own style and stays as it is. */
export const textJs = (code) => code.replace(/(['"])(?=[^'"\n]*\((?:min|max)-width:)[^'"\n@{]*\1/g, rem)

const LARGE = ':root[data-big]'
const px = (body, what) => { const v = new RegExp(`(?:^|[;\\s])${what}:\\s*(\\d+)px\\s*(?:;|$)`).exec(body)?.[1]; return v && +v }
/** The rules that let the text of `css` go on over another line, and the boxes of one line grow. */
export function uncut(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const out = [], open = []
  for (let i = 0, from = 0; i < css.length; i++) {
    if (css[i] === '{') { open.push(css.slice(from, i).trim()); from = i + 1 } else if (css[i] === ';' && !open.length) from = i + 1
    else if (css[i] === '}') {
      const head = open.pop(), body = css.slice(from, i), lines = /-webkit-line-clamp:\s*(\d+)/.exec(body)?.[1], high = px(body, 'height'), tall = high >= 14 && high <= 80 && !/textarea/.test(head) && /(?:^|[;\s])(?:font|font-size|line-height):/.test(body) && high
      const does = [/text-overflow:\s*ellipsis/.test(body) && 'white-space: normal; overflow-wrap: break-word', lines && `-webkit-line-clamp: ${2 * lines}`,
        tall && (/\bt[dh]$/.test(head) ? `height: calc(${tall}px + var(--up))` : `height: auto; min-height: calc(${tall}px + var(--up))`), tall && px(body, 'width') === tall && `width: auto; min-width: calc(${tall}px + var(--up))`].filter(Boolean).join('; ')
      if (does && head[0] !== '@' && !head.includes('::')) out.push([...open, `${LARGE} :is(${head})`, does])
      from = i + 1
    }
  }
  return out.map((r) => { const does = r.pop(); return `${r.join(' { ')} { ${does}; }${' }'.repeat(r.length - 1)}` }).join('\n')
}
const sheets = (dir) => readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.css') && !f.endsWith('bigText.css')).sort().map((f) => readFileSync(join(dir, f), 'utf8'))

export const textPlugin = () => ({
  name: 'pacer-text',
  enforce: 'pre',
  transform(code, id) {
    if (id.includes('/node_modules/')) return
    if (/\/kit\/bigText\.css$/.test(id)) return { code: textCss(`${sheets(dirname(dirname(id))).map(uncut).filter(Boolean).join('\n')}\n${code}`), map: null }
    if (/\.css($|\?)/.test(id)) return { code: textCss(code), map: null }
    if (/\/src\/(?!analysis\/|export\/).*\.tsx?$/.test(id) && /\((min|max)-width:/.test(code)) return { code: textJs(code), map: null }
  },
})
