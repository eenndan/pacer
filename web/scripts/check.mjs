// `npm run check`: every calculation check, as many at once as there are processors and the longest first, each a process of its own; the output of those that failed, a line for the rest.
//   npm run check            all of them
//   npm run check -- pair    those whose name has this in it
//   npm run check -- --shard 1/2   the first of two parts, each about as long: every check is in exactly one
import { spawn } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deal } from './edge-runner.mjs'

const web = fileURLToPath(new URL('..', import.meta.url)), tsx = join(web, 'node_modules/.bin/tsx')
const CHECKS = {
  changes: ['node', 'scripts/changes_check.mjs'],
  css: ['node', 'scripts/css_check.mjs'],
  quiet: ['node', 'scripts/quiet_check.mjs'],
  text: ['node', 'scripts/text_check.mjs'],
  texts: ['node', 'scripts/texts_check.mjs'],   // the drafts of the privacy text and the rules say what the code does
  paths: ['node', 'scripts/paths_check.mjs'],
  new: ['node', 'scripts/new_check.mjs'],
  focus: ['node', 'scripts/focus_check.mjs'],
  said: ['node', 'scripts/said_check.mjs'],
  look: ['node', 'scripts/look_check.mjs'],
  lang: [tsx, 'src/kit/lang_check.ts'],
  words: ['node', 'scripts/plain_check.mjs'],
  walks: ['node', 'scripts/smoke.mjs', '--list'],   // each file of them loads, and no two have one name
  map: ['node', 'scripts/map_check.mjs'],
  trim: ['node', 'scripts/trim_check.mjs'],   // the film library reads and writes as before without what is left out of it
  what: ['node', 'scripts/what_check.mjs'],   // no job of the workflow is left out that has work
  core: ['node', 'core/check.mjs'],
  analysis: ['node', 'src/analysis/check.mjs'],
  social: ['node', 'src/social/check.mjs'],
  compare: [tsx, 'src/compare/check.ts'],
  zones: [tsx, 'src/days/zones_check.ts'],
  corner: [tsx, 'src/compare/corner_check.ts'],
  told: [tsx, 'src/analyses/told_check.ts'],
  names: [tsx, 'src/compare/names_check.ts'],
  tale: [tsx, 'src/compare/tale_check.ts'],
  truth: [tsx, 'src/compare/part_check.ts'],
  inside: [tsx, 'src/compare/inside_check.ts'],
  road: [tsx, 'src/compare/roadCheck.ts'],
  same: [tsx, 'src/social/road_check.ts'],
  outof: [tsx, 'src/social/outOf_check.ts'],
  strays: [tsx, 'src/compare/stray_check.ts'],
  plain: [tsx, 'src/compare/plain_check.ts'],
  says: [tsx, 'src/app/says_check.ts'],
  eta: [tsx, 'src/export/eta_check.ts'],
  layouts: [tsx, 'src/analysis/layouts_check.ts'],
  finish: [tsx, 'src/app/finish_check.ts'],
  lead: [tsx, 'src/app/lead_check.ts'],
  runs: [tsx, 'src/app/runs_check.ts'],
  oneday: [tsx, 'src/app/day_check.ts'],
  wander: [tsx, 'src/analysis/wander_check.ts'],
  slowest: [tsx, 'src/analysis/slowest_check.ts'],
  open: [tsx, 'src/compare/open_check.ts'],
  drift: [tsx, 'src/compare/drift_check.ts'],
  two: [tsx, 'src/compare/two_check.ts'],
  level: [tsx, 'src/compare/level_check.ts'],
  mine: [tsx, 'src/drivers/check.ts'],
  steady: [tsx, 'src/analysis/steady_check.ts'],
  film: [tsx, 'src/analysis/film_check.ts'],
  official: [tsx, 'src/analysis/official_check.ts'],
  place: [tsx, 'src/compare/place_check.ts'],
  motion: [tsx, 'src/compare/motion_check.ts'],
  demux: [tsx, 'src/demux/check.ts'],
  seams: [tsx, 'src/demux/seams_check.ts'],
  hostile: [tsx, 'src/demux/hostile.ts'],
  logger: [tsx, 'src/demux/logger_check.ts'],
  gmeter: [tsx, 'src/analysis/gmeter_check.ts'],
  friends: [tsx, 'src/friends/check.ts'],
  clubs: [tsx, 'src/clubs/check.ts'],
  race: [tsx, 'src/clubs/race_check.ts'],
  first: [tsx, 'src/clubs/first_corner_check.ts'],
  talk: [tsx, 'src/talk/check.ts'],
  outside: [tsx, 'src/social/hostile.ts'],
  begin: [tsx, 'src/watch/begin_check.ts'],
  films: [tsx, 'src/world/turns_check.ts'],
  mp4: [tsx, 'src/world/sampleMp4_check.ts'],
  opus: [tsx, 'src/talk/opus_check.ts'],
  pair: [tsx, 'src/social/pair_check.ts'],
  day: [tsx, 'src/days/recap_check.ts'],
  scrub: [tsx, 'src/video/scrub_check.ts'],
  asfilmed: [tsx, 'src/analysis/as_filmed_check.ts'],
  odd: [tsx, 'src/analysis/odd_check.ts'],
  newer: [tsx, 'src/analysis/newer_check.ts'],
  season: [tsx, 'src/social/season_check.ts'],
  chartplace: [tsx, 'src/app/chart_place_check.ts'],
  backup: [tsx, 'scripts/contract/backup_check.ts'],
  code: [tsx, 'online/qr_check.ts'],
  zip: [tsx, 'online/zip_check.ts'],
}
/** Seconds of a processor each takes, where that is more than one (SRV-94): --shard deals them out by it. */
const LONG = { odd: 30, truth: 127, wander: 82, two: 68, place: 43, drift: 34, film: 34, compare: 32, road: 22, logger: 20, motion: 19, analysis: 18, chartplace: 5, asfilmed: 25, social: 13, steady: 12, same: 11, inside: 9, gmeter: 3, begin: 2, friends: 2, official: 2 }
const asked = process.argv.slice(2), at = asked.indexOf('--shard'), [part, parts] = at < 0 ? [1, 1] : asked.splice(at, 2)[1].split('/').map(Number)
if (!(part >= 1 && part <= parts)) { console.error('--shard takes I/N, 1 ≤ I ≤ N'); process.exit(2) }
const names = deal(Object.keys(CHECKS).filter((n) => !asked.length || asked.some((a) => n.includes(a))), parts, (n) => LONG[n] ?? 1)[part - 1]
if (!names.length) { console.error(`no check is called that: ${Object.keys(CHECKS).join(', ')}`); process.exit(2) }
const from = performance.now(), s = (ms) => `${(ms / 1000).toFixed(1)} s`
const run = (name) => new Promise((done) => {
  const [cmd, ...args] = CHECKS[name], from = performance.now(), p = spawn(cmd, args, { cwd: web, stdio: ['ignore', 'pipe', 'pipe'] }), out = []
  p.stdout.on('data', (b) => out.push(b))
  p.stderr.on('data', (b) => out.push(b))
  p.on('error', (e) => { out.push(Buffer.from(String(e))); done([name, false]) })
  p.on('close', (code, signal) => {
    const text = Buffer.concat(out).toString().trimEnd(), ok = code === 0
    if (!ok || asked.length) console.log(text)
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(9)} ${s(performance.now() - from)}${ok ? '' : `  (${signal ?? `exit ${code}`})`}`)
    done([name, ok])
  })
})
// Forty at once on four processors made the longest of them, which nothing can shorten, wait for all the others (SRV-94).
const left = [...names], told = []
await Promise.all(Array.from({ length: Math.min(availableParallelism(), left.length) }, async () => { for (let n; (n = left.shift());) told.push(await run(n)) }))
const failed = told.filter(([, ok]) => !ok).map(([n]) => n)
console.log(failed.length ? `${failed.length} of ${names.length} failed: ${failed.join(', ')}` : `${names.length} checks, ${s(performance.now() - from)}`)
process.exit(failed.length ? 1 : 0)
