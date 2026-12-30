// The list of what is new (server/scripts/new.mjs) that `npm run update` prints and `npm run new` has whole: a line each out of changes/, the app's alone, from as many days and corners of it as there are (SRV-102).
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { bullets, came, dull, line, some, told, within } from '../../server/scripts/new.mjs'

const wrong = [], is = (what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`) }
is('the first sentence alone', line('Web: a lap can be left out. It counts again by one press. (#12)'), 'A lap can be left out')
is('a figure is no end of a sentence', line('Laps 0.12 s apart are told as level.'), 'Laps 0.12 s apart are told as level')
is('a long one ends where a part of it does', line('Home tells a coach which of their drivers has a new lap since the last review; a press opens it, and the one before beside it'), 'Home tells a coach which of their drivers has a new lap since the last review')
is('or at a word', line(`${'word '.repeat(30)}end`), `W${'word '.repeat(19).slice(1).trim()}…`)
const text = '### Added\n\n- Web: one\n  thing.\n- Desktop thing.\n\n### Fixed\n- Web: another.\n'
is('the app\'s by whose file it is', bullets(text).map((b) => [b.group, b.words]), [['Added', 'Web: one thing.'], ['Added', 'Desktop thing.'], ['Fixed', 'Web: another.']])
is('or by its own word', bullets(text, false).map((b) => b.words), ['Web: one thing.', 'Web: another.'])
const x = (l, of, added = true) => ({ line: l, of, added }), days = [{ day: '2026-12-02', news: [x('a', 's1'), x('b', 's1'), x('c', 's2'), x('d', 's3', false)], mended: 2 }, { day: '2026-12-01', news: [x('e', 's1'), x('f', 's4')], mended: 0 }]
is('from each day and each corner first', some(days, 3).map((n) => n.line), ['a', 'c', 'f'])
is('what is new before what is other', some(days, 5).map((n) => n.line), ['a', 'b', 'c', 'e', 'f'])
is('as it is printed', told(days, { most: 3 }), ['Wednesday 2 December', '  a', '  c', 'Tuesday 1 December', '  f', 'And 3 more, 2 things put right.'])
is('a day at a time', told(days, { each: 2 }), ['Wednesday 2 December', '  a', '  c', '  and 2 more, 2 things put right', 'Tuesday 1 December', '  e', '  f'])
is('nothing new', told([], { most: 10 }), [])
is('no word for who runs the server among the ten', some([{ day: '2026-12-02', news: [x('Staff is told by mail', 's1'), x('b', 's2', false)], mended: 0 }], 1).map((n) => n.line), ['b'])
is('of a day first what one would tell a friend', some([{ day: '2026-12-02', news: [x('A first Tab leads past the menu', 's1'), x('Letter keys can be turned off in Settings', 's2'), x('A clock beside the film', 's3'), x('A coach sees which of their drivers has a new lap', 's4')], mended: 0 }], 4).map((n) => n.line), ['A coach sees which of their drivers has a new lap', 'A first Tab leads past the menu', 'Letter keys can be turned off in Settings', 'A clock beside the film'])
if (!(dull('A first Tab leads past the menu') > dull('A clock beside the film'))) wrong.push('a Tab key is no news to a friend')
{ // Out of a history: written late into a file that was there, merged days after it was written, taken back, folded by a release, said otherwise.
  const at = mkdtempSync(join(tmpdir(), 'pacer-new-')); within(at)
  const git = (day, ...a) => { const when = `${day}T12:00:00Z`, r = spawnSync('git', ['-C', at, '-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when } }); if (r.status) throw new Error(r.stderr); return r.stdout.trim() }
  const put = (f, ...l) => writeFileSync(join(at, 'changes', `${f}.md`), `### Added\n${l.map((w) => `- ${w}\n`).join('')}`), commit = (day) => { git(day, 'add', '-A'); git(day, 'commit', '-qm', day) }
  mkdirSync(join(at, 'changes')); git('2026-12-01', 'init', '-q', '-b', 'main'); put('srv-1-a', 'There from the first day on'); writeFileSync(join(at, 'CHANGELOG.md'), ''); commit('2026-12-01'); const was = git('2026-12-01', 'rev-parse', 'HEAD')
  git('2026-12-02', 'switch', '-qc', 'side'); put('srv-2-late', 'Written on the second, there on the fifth'); commit('2026-12-02'); git('2026-12-02', 'switch', '-q', 'main')
  put('srv-1-a', 'There from the first day on, with a word more', 'Added to it on the third'); put('srv-3-gone', 'Taken back again later on'); put('srv-4-fold', 'In a release since then'); put('f1-desk', 'The desktop alone', 'Web: the app as well'); commit('2026-12-03')
  rmSync(join(at, 'changes/srv-3-gone.md')); commit('2026-12-04'); git('2026-12-05', 'merge', '-q', '--no-ff', '-m', 'm', 'side')
  rmSync(join(at, 'changes/srv-4-fold.md')); writeFileSync(join(at, 'CHANGELOG.md'), 'x'); commit('2026-12-06')
  const of = (w) => came(w).map((d) => [d.day.slice(-2), ...d.news.map((n) => n.line).sort()])
  is('out of a history', of(was), [['05', 'Written on the second, there on the fifth'], ['03', 'Added to it on the third', 'In a release since then', 'The app as well']])
  is('nothing since now', of('HEAD'), [])
  rmSync(at, { recursive: true, force: true })
}
// Those that are there now: each has a line of its own to give.
const dir = join(fileURLToPath(new URL('../..', import.meta.url)), 'changes'); let n = 0
for (const f of readdirSync(dir).filter((f) => f.endsWith('.md'))) for (const b of bullets(readFileSync(join(dir, f), 'utf8'))) { const l = line(b.words); n++; if (!l || [...l].length > 97 || /\n/.test(l)) wrong.push(`changes/${f}: "${l}"`) }
console.log(wrong.length ? wrong.join('\n') : `new: ${n} lines of changes/ fit into one of a terminal each`)
process.exit(wrong.length ? 1 : 0)
