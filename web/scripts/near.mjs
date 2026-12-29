// How near each smoke walk came to its limit on GitHub in the last day (SRV-94): `node scripts/near.mjs [hours]`, once a day by .github/workflows/web-near.yml.
// A walk grows by a state here and there, and nobody saw it until it was red: 'new-states-in-the-sun' went from 115 to 300 s in ten hours, where 270 were allowed.
// Read off the runs' own logs through `gh`; the limits are those of this checkout (smoke.mjs `most`).
import { execFile, execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const hours = Number(process.argv[2] ?? 24), repo = process.env.GITHUB_REPOSITORY ?? 'eenndan/pacer', since = new Date(Date.now() - hours * 36e5).toISOString()
let unread = 0
const gh = (path, jq) => new Promise((ok) => execFile('gh', ['api', path, ...(jq ? ['--jq', jq] : [])], { maxBuffer: 2 ** 28 }, (e, out) => { if (e) unread++; ok(e ? '' : out) }))
/** So many runs, the newest: each is some four jobs, and a repository may ask GitHub a thousand things an hour, web.yml's jobs with it. */
const MOST = 60
const limit = Object.fromEntries(execFileSync(process.execPath, ['scripts/smoke.mjs', '--list'], { encoding: 'utf8', cwd: fileURLToPath(new URL('..', import.meta.url)) }).trim().split('\n').map((l) => { const [n, , s] = l.split(/ {2,}/); return [n, parseFloat(s)] }))

const runs = []
for (let page = 1; page < 9; page++) {
  const some = (await gh(`repos/${repo}/actions/workflows/web.yml/runs?per_page=100&page=${page}&status=completed&created=${encodeURIComponent(`>=${since}`)}`, '.workflow_runs[].id')).trim().split('\n').filter(Boolean)
  runs.push(...some)
  if (some.length < 100 || runs.length >= MOST) break
}
const all = runs.length
runs.splice(MOST)
const each = async (all, f) => { const left = [...all]; await Promise.all(Array.from({ length: 6 }, async () => { for (let x; (x = left.shift());) await f(x) })) }
const jobs = [], took = {}
await each(runs, async (id) => jobs.push(...(await gh(`repos/${repo}/actions/runs/${id}/jobs?per_page=100`, '.jobs[] | select(.name | startswith("smoke (")) | select(.conclusion == "success" or .conclusion == "failure") | .id')).trim().split('\n').filter(Boolean)))
await each(jobs, async (id) => { for (const [, n, s] of (await gh(`repos/${repo}/actions/jobs/${id}/logs`)).matchAll(/Z ok +([\w-]+) {2}([\d.]+) s/g)) (took[n] ??= []).push(Number(s)) })
if (!Object.keys(took).length) { console.error(`no smoke job of the last ${hours} hours could be read (${unread} answers missing)`); process.exit(1) }

const rows = Object.entries(took).filter(([n]) => limit[n]).map(([n, all]) => { all.sort((a, b) => a - b); return { n, runs: all.length, mid: all[all.length >> 1], most: all.at(-1), part: all.at(-1) / limit[n] } }).sort((a, b) => b.part - a.part)
const out = `## Smoke walks and their limits\n\nThe last ${hours} hours: ${jobs.length} jobs of ${runs.length} runs${all > runs.length ? ', the newest of more' : ''}${unread ? `; **${unread} could not be read**` : ''}. The fifteen nearest to being called stuck.\n\n| walk | runs | usual, s | longest, s | limit, s | of it |\n|---|---|---|---|---|---|\n${rows.slice(0, 15).map((r) => `| ${r.part > 0.75 ? `**${r.n}**` : r.n} | ${r.runs} | ${r.mid.toFixed(0)} | ${r.most.toFixed(0)} | ${limit[r.n]} | ${(100 * r.part).toFixed(0)} % |`).join('\n')}\n`
console.log(out)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, out)
for (const r of rows.filter((r) => r.part > 0.75)) console.log(`${process.env.GITHUB_ACTIONS ? '::warning title=A walk near its limit::' : 'near its limit: '}${r.n}: ${r.most.toFixed(0)} of ${limit[r.n]} s`)
