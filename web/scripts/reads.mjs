// Which online walks look at what a change touches (SRV-94), most first. A pull request runs those of a minute and less; `together` and `left` are longer, and each was red on
// web/main only after a pull request that was green (#1702, #1687).
//   git diff --no-renames -U0 origin/web/main... > diff && node scripts/online.mjs --list --quick --for diff
// Read off the walks themselves, so that nobody has to keep a list. A walk looks at a file of the app where
//   - it opens a page by the name of the file or its folder: `#/compare/…` and src/compare/Losses.tsx, src/app/ComparePane.tsx
//   - it looks for a part by a class that file gives: `.k-toast` and src/kit/toast.ts
//   - it asks for words that the change takes out
// A walk that opens twenty pages is about each of them less than one that opens three. One whose own file is changed, or one that it takes from, comes before all others.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { reach } from './what.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const one = (w) => w.toLowerCase().replace(/yses$/, 'ysis').replace(/([^is])s$/, '$1')
/** app/ComparePane.tsx → analyse, app, compare, pane; clubs/ → club. What is in app/ is the page of an opened recording. */
const names = (path) => [...(path.startsWith('app/') ? ['analyse'] : []), ...path.replace(/\.\w+$/, '').split(/[/_.-]|(?<=[a-z])(?=[A-Z])/).filter(Boolean).map(one)]
/** Words alone, of a text or a pattern. */
const plain = (s) => s.replace(/\\[bsdwS][+*]?|[^\p{L}\p{N}’']+|(?<!\p{L})[’']+|[’']+(?!\p{L})/gu, ' ').replace(/ +/g, ' ').toLowerCase().trim()
/** What a line of code says to people: in quotes, or between tags. Two words at the least, for one is said everywhere. */
const says = (l) => [...l.matchAll(/'([^'\n]+)'|"([^"\n]+)"|`([^`\n]+)`|>([^<>{}\n]+)(?=[<{])/g)].flatMap((m) => (m[1] ?? m[2] ?? m[3] ?? m[4]).split(/\$\{[^}]*\}/)).map(plain).filter((w) => w.includes(' '))

/** The text of `git diff -U0`: each file, and the lines taken out of it. */
export function byFile(text) {
  const files = {}
  let out
  for (const l of text.split('\n')) {
    const m = /^diff --git a\/(.+?) b\//.exec(l)
    if (m) out = files[m[1]] = []
    else if (out && l.startsWith('-') && !l.startsWith('---')) out.push(l.slice(1))
  }
  return files
}
/** `files` as byFile gives them, `walks`: { name: its file }. Those that look at any of it, most first, and before all those that are changed themselves (`own`): [{ name, own, much, why }]. */
export function reads(files, walks) {
  const app = Object.keys(files).filter((f) => /^web\/(src|online)\/.*\.(tsx?|js|css)$/.test(f) && !/_check\.ts$/.test(f))
  const is = new Map(app.map((f) => [f, { names: names(f.replace(/^web\/(src|online)\//, '')), text: existsSync(join(root, f)) ? readFileSync(join(root, f), 'utf8') : files[f].join('\n') }]))
  const out = new Set(app.flatMap((f) => files[f].filter((l) => !/^\s*(\/\/|\/?\*|import )/.test(l)).flatMap(says)))
  return Object.entries(walks).map(([name, file]) => {
    const text = readFileSync(join(root, file), 'utf8').replace(/^\s*\/\/.*$/gm, ''), words = ` ${plain(text)} `, made = reach([file]), why = []
    const pages = new Set([...text.matchAll(/#\/([a-z]+)/g)].map((m) => one(m[1]))), parts = [...new Set([...text.matchAll(/\.([a-z][a-z0-9]*-[a-z0-9-]+)/g)].map((m) => m[1]))]
    let much = 0, own = false
    const add = (n, what) => { much += n; why.push(what) }
    for (const f of Object.keys(files)) if (f.startsWith('web/scripts/') && made.has(f)) { own = true; why.push(`${f} is its own`) }
    for (const w of out) if (words.includes(` ${w} `)) add(1, `“${w}” is taken out`)
    for (const [f, { names, text }] of is) {
      const page = names.find((n) => pages.has(n)), part = parts.find((c) => new RegExp(`(?<![\\w-])${c}(?![\\w-])`).test(text))
      if (part) add(1 / parts.length, `.${part} in ${f}`)
      if (page) add(1 / pages.size, `#/${page}: ${f}`)
    }
    return { name, own, much, why }
  }).filter((r) => r.own || r.much).sort((a, b) => b.own - a.own || b.much - a.much || (a.name < b.name ? -1 : 1))
}
/** Of these, from the first on, what goes into `most` seconds; and always those that are changed themselves. */
export function within(found, most, secs) {
  let s = 0
  return found.filter((r) => { const goes = r.own || s + secs(r.name) <= most; if (goes) s += secs(r.name); return goes })
}
