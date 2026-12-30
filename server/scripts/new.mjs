// `npm run new -- [<days> | --since <commit>] [--all]`: what is new in the app, for whoever has it on a machine of their own: by day, the newest first, a line each. Out of the lines that every change leaves in changes/ for
// the changelog, so that nobody writes them twice; those of the desktop program are left out. `npm run update` says what came since the version that ran (update.mjs).
import { spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

let root = fileURLToPath(new URL('../..', import.meta.url)); const WIDTH = 96
/** Of another checkout (web/scripts/new_check.mjs). */
export const within = (dir) => { root = dir }
const git = (...a) => { const r = spawnSync('git', ['-C', root, '-c', 'core.quotePath=false', ...a], { encoding: 'utf8', maxBuffer: 2 ** 28 }); return r.status === 0 ? r.stdout : '' }
/** The app's: by whose change it is, or by its own first word. What stands under `fix-`, `f1-` and the like is of the desktop program. */
const OURS = /^changes\/(web|srv|cto|claude)-/
/** A sentence or the part of one that can stand alone, in one line of a terminal. */
export function line(words) {
  const s = words.replace(/^Web: /, '').replace(/ ?\(#\d+\)$/, '').replace(/\s+/g, ' ').trim(), all = s[0].toUpperCase() + s.slice(1), first = /^.*?(?<!\b(?:e\.g|i\.e|vs|etc|No))[^.][.](?= [A-Z"“])/.exec(all)?.[0] ?? all
  if (first.length <= WIDTH) return first.replace(/\.$/, '')
  const part = [...first.matchAll(/[;:](?= )/g)].map((m) => m.index).filter((i) => i >= 40 && i <= WIDTH)
  const at = part.length ? part.at(-1) : first.lastIndexOf(' ', WIDTH - 1)
  return part.length ? first.slice(0, at) : `${first.slice(0, at).replace(/[,;:]$/, '')}…`
}
/** The bullets of a fragment, by what stands over them. */
export function bullets(text, ours = true) {
  const out = []; let group = '', on = null
  for (const l of text.split(/\r?\n/)) {
    const head = /^### (\w+)/.exec(l)
    if (head) { group = head[1]; on = null } else if (l.startsWith('- ')) out.push(on = { group, words: l.slice(2) }); else if (/^\s+\S/.test(l) && on) on.words += ` ${l.trim()}`; else on = null
  }
  return out.filter((b) => ours || b.words.startsWith('Web: '))
}
/** The files of these places, `commit:path`, in one go; null where there is none. */
function read(places) {
  const r = spawnSync('git', ['-C', root, 'cat-file', '--batch'], { input: places.join('\n'), maxBuffer: 2 ** 29 }), out = []; let at = 0
  for (const _ of places) { const end = r.stdout.indexOf(10, at), head = r.stdout.toString('utf8', at, end), n = / blob (\d+)$/.exec(head)?.[1]; at = end + 1; out.push(n === undefined ? null : r.stdout.toString('utf8', at, at + +n)); if (n !== undefined) at += +n + 1 }
  return out
}
/** What came to this line of versions between two of them: every bullet that is new or other, on the day it arrived there, whatever file it was written into and whenever; and how many things were put right. */
export function came(was, now = 'HEAD') {
  const steps = []; let at = null
  for (const l of git('log', '--first-parent', '-m', '--reverse', '--no-renames', '--format=:%H %cs', '--name-status', was ? `${was}..${now}` : now, '--', 'changes', 'CHANGELOG.md').split('\n')) {
    const c = /^:(\w+) (\S+)$/.exec(l), f = /^([A-Z])\t(.+)$/.exec(l)
    if (c) steps.push(at = { commit: c[1], day: c[2], files: [], folds: false }); else if (f?.[2] === 'CHANGELOG.md') at.folds = true; else if (f?.[2].endsWith('.md')) at.files.push([f[2], f[1]])
  }
  const all = [...new Set(steps.flatMap((s) => s.files.map(([f]) => f)))], before = was ? read(all.map((f) => `${was}:${f}`)) : all.map(() => null), texts = read(steps.flatMap((s) => s.files.filter(([, is]) => is !== 'D').map(([f]) => `${s.commit}:${f}`)))
  // Said a little otherwise it is the same one still.
  const key = (b) => b.words.split(' ').slice(0, 5).join(' '), of = (f, text) => (text === null ? [] : bullets(text, OURS.test(f))), had = new Map(all.map((f, i) => [f, new Set(of(f, before[i]).map(key))])), there = new Map(all.map((f) => [f, new Map()]))
  for (const s of steps) for (const [f, is] of s.files) {
    // Folded into the changelog by a release it stays; taken back it goes.
    if (is === 'D') { if (!s.folds) there.get(f).clear(); continue }
    const on = there.get(f), now_ = of(f, texts.shift()), keys = new Set(now_.map(key))
    for (const k of on.keys()) if (!keys.has(k)) on.delete(k)
    now_.forEach((b) => { const k = key(b), had_ = on.get(k); if (!had.get(f).has(k)) on.set(k, { ...b, day: had_?.day ?? s.day, n: had_?.n ?? steps.indexOf(s) }) })
  }
  const days = new Map()
  for (const [f, on] of there) {
    let lead = null
    for (const b of [...on.values()]) {
      const d = days.get(b.day) ?? days.set(b.day, { day: b.day, news: [], mended: 0 }).get(b.day)
      if (b.group === 'Fixed') { d.mended++; continue }
      // What stands first in a file is what the change is about.
      d.news.push({ line: line(b.words), added: b.group === 'Added', first: lead !== b.n, of: /^changes\/([a-z]+-\d+)/.exec(f)?.[1] ?? f, n: b.n })
      lead = b.n
    }
  }
  for (const d of days.values()) d.news.sort((a, b) => b.n - a.n)
  return [...days.values()].sort((a, b) => (a.day < b.day ? 1 : -1))
}
/** For whoever runs the server or writes the program, and not for who opens the app. */
const INSIDE = /\b(staff|servers?|npm|cloudflare|rows?|databases?|desktop('s)?|builds?)\b/i
/** Small print to who does not need it: keys, settings, a line or a browser that is weak. */
const SMALL = /\b(tab|keys?|keyboard|screen readers?|focus|letters?|contrast|settings?|shortcuts?|browsers?|firefox|safari|zip|files?|gps|slow line|menu|scrolls?|buttons?|fields?|columns?|tables?)\b/i
/** How little somebody would tell a friend of it: what is in it for them, or for people they drive with, before how a page looks; what ends in the middle last. */
export const dull = (l) => (SMALL.test(l) ? 30 : 0) + (/\b(you|your|yourself|friends?|clubs?|coach|drivers?)\b/i.test(l) ? 0 : 1) + (/…$/.test(l) ? 1 : 0)
/** `n` of them, from as many days and from as many corners of the app as there are: what is new before what is other. They stay in their order, the newest first, but for the first line of a day: that is the one somebody would tell a friend. */
export function some(days, n) {
  const all = days.flatMap((d) => d.news.map((x) => ({ ...x, day: d.day }))), took = new Set(), count = (k, v) => [...took].filter((x) => x[k] === v).length
  while (took.size < Math.min(n, all.length)) {
    let best = null, least = Infinity
    for (const x of all) if (!took.has(x)) { const w = (INSIDE.test(x.line) ? 1000 : 0) + (x.added ? 0 : 100) + (x.first === false ? 10 : 0) + dull(x.line) + count('day', x.day) * 2 + count('of', x.of) * 2; if (w < least) [best, least] = [x, w] }
    took.add(best)
  }
  const mine = all.filter((x) => took.has(x)), own = (x) => (INSIDE.test(x.line) ? 1000 : 0) + (x.added ? 0 : 100) + dull(x.line)
  return days.flatMap((d) => { const of = mine.filter((x) => x.day === d.day), lead = of.reduce((a, b) => (own(b) < own(a) ? b : a), of[0]); return lead ? [lead, ...of.filter((x) => x !== lead)] : [] })
}
const named = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
/** As it is printed. `most`: so many lines in all; or `each` day so many. */
export function told(days, { most = Infinity, each = Infinity } = {}) {
  const out = [], left = (n, mended) => [n && `${n} more`, mended && `${mended} ${mended === 1 ? 'thing' : 'things'} put right`].filter(Boolean).join(', '), chosen = most < Infinity ? some(days, most) : days.flatMap((d) => some([d], each))
  for (const d of days) {
    const mine = chosen.filter((x) => x.day === d.day)
    if (!mine.length && (most < Infinity || !d.mended)) continue
    out.push(named(d.day), ...mine.map((x) => `  ${x.line}`))
    if (most === Infinity) { const l = left(d.news.length - mine.length, d.mended); if (l) out.push(`  ${mine.length ? 'and ' : ''}${l}`) }
  }
  if (most < Infinity) { const l = left(days.reduce((n, d) => n + d.news.length, 0) - chosen.length, days.reduce((n, d) => n + d.mended, 0)); if (l) out.push(`And ${l}.`) }
  return out
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  // `npm run new --all` without the two dashes: npm keeps the word for itself, and says it here.
  const args = process.argv.slice(2), whole = args.includes('--all') || process.env.npm_config_all === 'true', rest = args.filter((a) => a !== '--all' && a !== '--since'), [x] = rest, n = /^\d{1,3}$/.test(x ?? '') ? +x : null
  const since = x === undefined || n !== null ? null : git('rev-parse', '-q', '--verify', `${x}^{commit}`).trim()
  if (rest.length > 1 || since === '' || (args.includes('--since') && !since)) { console.error('npm run new -- [<days> | --since <commit>] [--all]'); process.exit(1) }
  const from = new Date(Date.now() - ((n ?? 7) - 1) * 864e5).toISOString().slice(0, 10), days = came(since ?? git('rev-list', '--first-parent', '-1', `--before=${from}T00:00:00Z`, 'HEAD').trim())
  console.log(days.length ? [...told(days, whole ? {} : { each: 8 }), ...(whole ? [] : [`\nAll of it: npm run new -- ${since ? `--since ${since.slice(0, 9)} ` : n ? `${n} ` : ''}--all`])].join('\n') : since ? 'Nothing new since then.' : `Nothing new in ${n ?? 7} days.`)
}
