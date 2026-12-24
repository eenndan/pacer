// Text as large as the person asked their browser for (WEB-278). The sources say every text size in px, as it is at the usual default of 16 px; this
// says it in rem, the one unit that follows the browser's default, in the dev server and in the build. At 16 px nothing is moved by it.
//
//   font-size, font, line-height, --t-*   Npx → rem. Above BIG a title grows by as many px as text of BIG does, not twofold: it is easy to read already.
//   @media, @container                    a width or a height in px → rem: twice the text in the same window is half the room, so it gets the
//                                         layout of a smaller window. The same in a script, for a string that is a query: '(max-width: 767px)'.
//
// A size that must stay as it is, whatever the default: 12PX. A box that holds one line of text grows with --up (index.html), 0 px at 16.
const BIG = { font: 20, line: 28 }

const n = (v) => String(+v.toFixed(5)).replace(/^0\./, '.')
const size = (big) => (_, px) => (+px <= big ? `${n(px / 16)}rem` : `calc(${n(px - big)}px + ${n(big / 16)}rem)`)
const PX = /(?<![\w.#-])(\d*\.?\d+)px\b/g, rem = (s) => s.replace(PX, (_, px) => `${n(px / 16)}rem`)
/** `16px/24px var(--font)`: a size and, behind a slash, its line. */
const both = (v) => v.replace(/^([^/]*)(\/\s*[^\s]+)?/, (_, font, line = '') => font.replace(PX, size(BIG.font)) + line.replace(PX, size(BIG.line)))

export function textCss(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ''))
    .replace(/(?<=[{;\s])(font-size|font|line-height|--t-[a-z]+)(\s*:\s*)([^;}]+)/g, (_, what, is, v) => what + is + (what === 'line-height' ? v.replace(PX, size(BIG.line)) : both(v)))
    .replace(/@(?:media|container)[^{]+/g, rem)
}
/** Queries in a script. A page that is saved as a file (analysis/, export/) has its own style and stays as it is. */
export const textJs = (code) => code.replace(/(['"])(?=[^'"\n]*\((?:min|max)-(?:width|height):)[^'"\n@{]*\1/g, rem)

export const textPlugin = () => ({
  name: 'pacer-text',
  enforce: 'pre',
  transform(code, id) {
    if (id.includes('/node_modules/')) return
    if (/\.css($|\?)/.test(id)) return { code: textCss(code), map: null }
    if (/\/src\/(?!analysis\/|export\/).*\.tsx?$/.test(id) && /\((min|max)-(width|height):/.test(code)) return { code: textJs(code), map: null }
  },
})
