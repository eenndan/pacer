// Every stylesheet, once a page has brought it, stays for all the pages after it: a class two components both style by its bare name
// is one's rule on the other's elements, but only after a certain order of visits (WEB-268, WEB-276). So a name belongs to one sheet:
//   1. `.x { }`, with no other sheet's class before it, stands in one component's sheet;
//   2. a plain word (no hyphen) that is one sheet's `.x { }` is no other sheet's `.its-own.x { }`;
//   3. a keyframe name is one sheet's;
//   4. what a `:has()` elsewhere in a selector styles is named by a class, never by its tag or "anything but": the browser keeps one list of
//      what all such rules may change, and one `div` or `:not(.x)` in it had every element of the page looked at again whenever one came or
//      went, a lap of Home as it scrolled in (SRV-45: 5 ms each on this Mac, 0.3 without; a phone four to six times that);
//   5. as built (hover-plugin.mjs) no `:hover` stands outside `@media (hover: hover)`, and what comes in sight by a hover alone is in TOUCH below, with
//      how a finger gets to it (SRV-76).
// The kit and index.html are there for everybody, and app.css is that to the studio's other sheets. Another web folder may be named.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { hoverCss, parts as rules } from './hover-plugin.mjs'

const web = process.argv[2] ?? fileURLToPath(new URL('..', import.meta.url))
const FOR_ALL = (file) => file === 'index.html' || file.startsWith('src/kit/')
const STUDIO = 'src/app/app.css'
/** Rule 5: what a hover brings in sight, by the last class of what is hidden without it. */
const TOUCH = {
  split: 'half in sight (hover: none)', 'sector-h': 'in sight (hover: none)', vs: "'Compare' in the lap's menu", 'pass-say': 'a tap: .all', 'duo-play': 'a tap on the film pauses it',
  'ms-do': 'a message held', 'nav-i': 'the word stands under it (hover: none)', 'pt-hover': "the lap's page, which a tap opens", 'w-scrub': 'held: .held',
}
/** One component in several sheets, which always come together: Watch places the lap and its buttons, Lap.css lays them out in it; the comparison's
 *  player and its grid of three and four. */
const ONE = [['src/compare/ComparePlayer.css', 'src/compare/Grid.css'], ['src/social/watch.css', 'src/watch/Lap.css', 'src/watch/Acts.css']]

/** The selectors and the keyframe names of a sheet, each with its line. */
function read(css) {
  const selectors = [], frames = [], open = []
  let from = 0, quote = '', line = 1
  css = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '))
  for (let i = 0; i < css.length; i++) {
    const c = css[i]
    if (c === '\n') line++
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = '' } else if (c === '"' || c === "'") quote = c
    else if (c === ';') from = i + 1
    else if (c === '}') { open.pop(); from = i + 1 } else if (c === '{') {
      const head = css.slice(from, i).trim(), inside = open.at(-1), name = /^@(?:-webkit-)?keyframes\s+(\S+)/.exec(head)?.[1]
      if (name) frames.push([name, line])
      else if (head[0] !== '@' && inside !== 'frames') for (const s of cut(head, /,/)) selectors.push([s, line, inside === 'print'])
      open.push(name ? 'frames' : /^@media print\b/.test(head) ? 'print' : inside ?? '')
      from = i + 1
    }
  }
  return { selectors, frames }
}
/** `text` cut where `at` says so, brackets left whole. */
function cut(text, at) {
  const parts = ['']
  let deep = 0
  for (const c of text) {
    if (c === '(' || c === '[') deep++
    if (c === ')' || c === ']') deep--
    if (!deep && at.test(c)) parts.push('')
    else parts[parts.length - 1] += c
  }
  return parts.map((p) => p.trim()).filter(Boolean)
}
const inBrackets = (names) => new RegExp(`:(?:${names})\\((?:[^()]|\\((?:[^()]|\\([^()]*\\))*\\))*\\)`, 'g')
const NOT = inBrackets('not'), HAS = inBrackets('has')
/** The classes an element must have: not those it must be without. */
const classes = (s) => [...s.replace(/\[[^\]]*\]/g, '').replace(NOT, '').matchAll(/\.(-?[A-Za-z_][\w-]*)/g)].map((m) => m[1])
/** Something of a class is asked for inside it. */
const held = (s) => (s.match(HAS) ?? []).some((h) => classes(h).length)
/** `s` keeps a rule to one place: a class or an id is asked for. The state of the page, on its body, is no place. */
const place = (s) => held(s) || !/^(body|html)\b/.test(s) && !/^\.(home|social)$/.test(s) && (classes(s).length > 0 || /#[A-Za-z]/.test(s.replace(NOT, '')))
/** `:is(.a, .b)` alone is a rule for .a and one for .b. */
const each = (s) => (/^:(is|where)\([^()]*\)$/.test(s) ? cut(s.slice(s.indexOf('(') + 1, -1), /,/) : [s])

const sheets = readdirSync(join(web, 'src'), { recursive: true }).filter((f) => f.endsWith('.css')).sort().map((f) => [`src/${f}`, readFileSync(join(web, 'src', f), 'utf8')])
const html = readFileSync(join(web, 'index.html'), 'utf8'), style = /<style>([\s\S]*?)<\/style>/.exec(html)
sheets.push(['index.html', html.slice(0, style.index).replace(/[^\n]/g, '') + style[1]])

const wide = []   // rule 4
/** The page itself, and the tags there is one of at most. */
const FEW = /^(html|body|header|figcaption)\b/
const bare = new Map(), second = new Map(), frames = new Map()     // name → sheet → line
const put = (map, name, file, line) => { const of = map.get(name) ?? map.set(name, new Map()).get(name); if (!of.has(file)) of.set(file, line) }
for (const [file, css] of sheets) {
  const all = read(css)
  for (const [name, line] of all.frames) put(frames, name, file, line)
  for (const [s, line, print] of all.selectors) {
    const parts = cut(s, /[\s>+~]/), last = parts.pop()
    if (!print && s.includes(':has(')) for (const one of each(last)) if (!FEW.test(one) && !/[.#[]/.test(one.replace(HAS, '').replace(NOT, ''))) wide.push(`${file}:${line}  ${s}`)
    if (/^(body|html)\b/.test(last)) continue
    const scoped = parts.some(place) || held(last)
    for (const one of each(last)) {
      const own = classes(one.replace(HAS, ''))
      if (!scoped && own.length === 1 && !/#[A-Za-z]/.test(one)) put(bare, own[0], file, line)
      for (const c of own.slice(1)) if (!c.includes('-')) put(second, c, file, line)
    }
  }
}

if (wide.length) {
  console.error(wide.map((w) => `FAIL  ${w}`).join('\n'))
  console.error(`${wide.length} rules with a :has() style something by its tag or by what it is not: give it a class, or a custom property set where the :has() is (rule 4 above)`)
  process.exit(1)
}
const lit = []   // rule 5
const shows = /(?<![\w-])(?:opacity:\s*1|display:\s*(?!none)|visibility:\s*visible|content:\s*attr|-webkit-line-clamp:\s*none|scale:\s*1|transform:\s*scale\(1\))/
const mouse = (file, css, on = false) => {
  for (const [head, body] of rules(css)) {
    if (body === undefined) continue
    if (head[0] === '@') { if (!/^@(?:-webkit-)?keyframes/.test(head)) mouse(file, body, on || /^@media[^{]*\(hover:\s*hover\)/.test(head)) } else if (head.includes(':hover')) {
      if (!on) lit.push(`${file}  ${head}: not in @media (hover: hover)`)
      if (shows.test(body)) for (const s of cut(head, /,/)) if (!classes(s).some((c) => TOUCH[c])) lit.push(`${file}  ${s}: seen by a mouse only? Say in TOUCH how a finger gets to it`)
    }
  }
}
const online = readdirSync(join(web, 'online')).filter((f) => f.endsWith('.css')).map((f) => [`online/${f}`, readFileSync(join(web, 'online', f), 'utf8')])
for (const [file, css] of [...sheets, ...online]) try { mouse(file, hoverCss(css)) } catch (e) { lit.push(`${file}  ${e.message}`) }
if (!/plugins:.*\bhoverPlugin\(\)/.test(readFileSync(join(web, 'vite.config.ts'), 'utf8'))) lit.push('vite.config.ts  hoverPlugin() is not among the plugins')
if (lit.length) {
  console.error(lit.map((w) => `FAIL  ${w}`).join('\n'))
  console.error(`${lit.length} rules for a mouse that a finger would leave lit, or never see (rule 5 above)`)
  process.exit(1)
}
const wrong = [], at = ([file, line]) => `${file}:${line}`
const studios = (name, a, b) => dirname(a) === dirname(STUDIO) && dirname(b) === dirname(STUDIO) && !!bare.get(name)?.has(STUDIO)
const clash = (name, a, b) => !FOR_ALL(a) && !FOR_ALL(b) && !studios(name, a, b) && !ONE.some((all) => all.includes(a) && all.includes(b))
for (const [kind, map] of [['.', bare], ['@keyframes ', frames]]) for (const [name, of] of map) {
  const all = [...of]
  if (all.some(([a], i) => all.slice(i + 1).some(([b]) => clash(name, a, b)))) wrong.push(`${kind}${name}  ${all.map(at).join('  ')}`)
}
for (const [name, of] of second) for (const [b, line] of of) for (const [a, first] of bare.get(name) ?? []) {
  if (a !== b && !bare.get(name).has(b) && clash(name, a, b)) wrong.push(`.${name}  ${a}:${first}  and on its own elements ${b}:${line}`)
}
if (wrong.length) {
  console.error(wrong.map((w) => `FAIL  ${w}`).join('\n'))
  console.error(`${wrong.length} names in two stylesheets: give one of them its component's prefix, or put a class of its own before it`)
  process.exit(1)
}
console.log(`ok    ${sheets.length} stylesheets, ${bare.size} classes by their bare names, each one sheet's`)
