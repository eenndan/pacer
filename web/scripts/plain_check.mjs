// Words that people who know Instagram, Strava or YouTube did not know, on the pages between people (SRV-101, web/docs/walks): each has one that everybody uses, and the old one
// does not come back. Said in the analysis of one's own recording (src/app, src/compare) some of them are right: those are not looked at, but where the word was found there.
// `npm run check -- words`; the text of a file is what stands in quotes or between tags.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const web = fileURLToPath(new URL('..', import.meta.url))
const PEOPLE = ['online', ...['social', 'community', 'messages', 'stories', 'watch', 'cards', 'friends', 'talk', 'analyses', 'badges', 'clubs', 'days', 'pages', 'duels', 'boards', 'collections'].map((d) => `src/${d}`)]
/** What was read twice, and what is said for it. */
const SAY = [
  [/\bHandle\b/, 'Username'],
  [/Who is driving\?/, 'Your name and picture'],
  [/Talk over it/, 'Record your voice'],
  [/[Vv]ertical clip/, 'Save a video'],
  [/How it went/, 'More'],
  [/Late braker/, 'Brave'],
  [/Say it about this place/, 'Add a comment'],
  [/This moment/, 'the place itself, by its name'],
  [/[Tt]elemetry day/, 'Track day'],
  [/Make it a day/, 'Save this day'],
  [/open session/, 'last recording'],
  [/['">]S\{\w+ \+ 1\}|['">]S[123]\b/, 'First, Middle, Last third'],
  [/'PB'/, 'the figure alone'],
]
const files = PEOPLE.flatMap((d) => { try { return readdirSync(join(web, d), { recursive: true }).map((f) => join(d, f)) } catch { return [] } }).filter((f) => /\.tsx?$/.test(f) && !/check\.ts$|node_modules|\/dev\./.test(f))
let bad = 0, read = 0
for (const f of files) {
  read++
  readFileSync(join(web, f), 'utf8').split('\n').forEach((line, i) => {
    const code = line.replace(/\/\*.*?\*\//g, '').replace(/^\s*(\/\/|\*|\/\*).*$/, '').replace(/\s\/\/ .*$/, '')
    const said = [...code.matchAll(/'((?:[^'\\]|\\.)*)'|"([^"]*)"|`([^`]*)`|>([^<>]*[A-Za-z][^<>]*)</g)].filter((m) => !/^\W*(?:\.\/|\.\.\/)/.test(m[0])).map((m) => m[0]).join('\n')
    for (const [w, say] of SAY) if (w.test(said)) { bad++; console.log(`${f}:${i + 1}: ${w.exec(said)[0]} — say: ${say}`) }
  })
}
// Nor two pieces of code in one folder whose names differ in capitals or in their ending alone: on a Mac they are one name, and esbuild took `Result.tsx` for `./result` on Linux too (SRV-104).
const names = new Map()
for (const d of ['src', 'online', 'scripts']) for (const f of readdirSync(join(web, d), { recursive: true })) {
  if (!/(?<!\.d)\.(tsx?|m?js)$/.test(f) || f.includes('node_modules')) continue
  const at = join(d, f), key = at.replace(/\.\w+$/, '').toLowerCase(), was = names.get(key)
  if (was) { bad++; console.log(`${was} and ${at}: give one of them another name`) }
  names.set(key, at)
}
if (read < 100) { console.log(`only ${read} files were read`); bad++ }
console.log(bad ? `${bad} words nobody new knows, or names too much alike` : `${read} files, plain`)
process.exit(bad ? 1 : 0)
