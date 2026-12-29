// How near each smoke walk came to its limit on GitHub in the last day (SRV-94): `node scripts/near.mjs [hours]`, once a day by .github/workflows/web-near.yml.
// A walk grows by a state here and there, and nobody saw it until it was red: 'new-states-in-the-sun' went from 115 to 300 s in ten hours, where 270 were allowed.
// Read off the runs' own logs through `gh`; the limits are those of this checkout (smoke.mjs `most`).
import { execFile, execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const hours = Number(process.argv[2] ?? 24), repo = process.env.GITHUB_REPOSITORY ?? 'eenndan/pacer', since = new Date(Date.now() - hours * 36e5).toISOString()
let unread = 0
/** What GitHub said to what it did not give, each with how often: "186 answers missing" was all there was to read, and nobody could tell why (29 December). */
const why = new Map()
/** The `gh` of GitHub's machines gives no log with colours in it unless it is asked to, and an older one does not know that word: it is said where it is asked for. All 195 logs were refused so. */
const COLOURS = '--allow-escape-sequences'
const run = (args) => new Promise((ok) => execFile('gh', ['api', ...args], { maxBuffer: 2 ** 28 }, (e, out, err) => ok({ e, out, err })))
const gh = async (path, jq) => {
  const args = [path, ...(jq ? ['--jq', jq] : [])]
  let { e, out, err } = await run(args)
  if (e && err.includes(COLOURS)) ({ e, out, err } = await run([...args, COLOURS]))
  if (e) { unread++; const said = (err.trim().split('\n').at(-1) || e.message.split('\n')[0]).replace(/\?\S+/g, '?…').replace(/\d{6,}/g, '…').slice(0, 200); why.set(said, (why.get(said) ?? 0) + 1) }
  return e ? '' : out
}
const reasons = () => [...why].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([said, n]) => `${n} × ${said}`).join('; ')
/** So many runs, the newest: each is some four jobs, and a repository may ask GitHub a thousand things an hour, web.yml's jobs with it. */
const MOST = 60
/** By what the run was for: a pull request asks some walks for a third of what they ask after a merge (smoke.mjs FEW), and gives them less. Held against the one limit of the machine this runs on, 239 of 450 s were "133 %". */
const limits = (event) => Object.fromEntries(execFileSync(process.execPath, ['scripts/smoke.mjs', '--list'], { encoding: 'utf8', cwd: fileURLToPath(new URL('..', import.meta.url)), env: { ...process.env, GITHUB_EVENT_NAME: event } }).trim().split('\n').map((l) => { const [n, , s] = l.split(/ {2,}/); return [n, parseFloat(s)] }))
const limit = { pull_request: limits('pull_request'), push: limits('push') }, of = (event) => limit[event === 'pull_request' ? 'pull_request' : 'push']

const runs = []
for (let page = 1; page < 9; page++) {
  const some = (await gh(`repos/${repo}/actions/workflows/web.yml/runs?per_page=100&page=${page}&status=completed&created=${encodeURIComponent(`>=${since}`)}`, '.workflow_runs[] | "\\(.id) \\(.event)"')).trim().split('\n').filter(Boolean)
  runs.push(...some)
  if (some.length < 100 || runs.length >= MOST) break
}
const all = runs.length
runs.splice(MOST)
const each = async (all, f) => { const left = [...all]; await Promise.all(Array.from({ length: 6 }, async () => { for (let x; (x = left.shift());) await f(x) })) }
const jobs = [], took = {}
await each(runs, async (run) => { const [id, event] = run.split(' '); jobs.push(...(await gh(`repos/${repo}/actions/runs/${id}/jobs?per_page=100`, '.jobs[] | select(.name | startswith("smoke (")) | select(.conclusion == "success" or .conclusion == "failure") | .id')).trim().split('\n').filter(Boolean).map((job) => [job, event])) })
await each(jobs, async ([id, event]) => { for (const [, n, s] of (await gh(`repos/${repo}/actions/jobs/${id}/logs`)).matchAll(/Z ok +([\w-]+) {2}([\d.]+) s/g)) (took[n] ??= []).push({ s: Number(s), limit: of(event)[n] }) })
if (!Object.keys(took).length) {
  // GitHub's limit is no fault of ours, and tomorrow there is another table. Anything else is: then this has stopped telling, and nobody would see it.
  const limited = why.size > 0 && [...why.keys()].every((x) => /rate limit|HTTP 429/i.test(x)), left = await new Promise((ok) => execFile('gh', ['api', 'rate_limit', '--jq', '.resources.core | "\\(.remaining) of \\(.limit) questions left"'], (e, out) => ok(e ? 'what is left of its limit it did not say' : out.trim())))
  const said = `no smoke job of the last ${hours} hours could be read: ${runs.length} runs, ${jobs.length} jobs, ${unread} answers missing${why.size ? ` (${reasons()})` : ''}; ${left}`
  console[limited ? 'log' : 'error'](`${process.env.GITHUB_ACTIONS && limited ? '::warning title=No table today, for GitHub’s limit::' : ''}${said}`)
  process.exit(limited ? 0 : 1)
}

const rows = Object.entries(took).map(([n, all]) => [n, all.filter((x) => x.limit).sort((a, b) => a.s - b.s)]).filter(([, all]) => all.length).map(([n, all]) => { const near = all.reduce((a, b) => (b.s / b.limit >= a.s / a.limit ? b : a)); const like = all.filter((x) => x.limit === near.limit); return { n, runs: like.length, mid: like[like.length >> 1].s, most: near.s, limit: near.limit, part: near.s / near.limit } }).sort((a, b) => b.part - a.part)
const out = `## Smoke walks and their limits\n\nThe last ${hours} hours: ${jobs.length} jobs of ${runs.length} runs${all > runs.length ? ', the newest of more' : ''}${unread ? `; **${unread} could not be read** (${reasons()})` : ''}. The fifteen nearest to being called stuck.\n\n| walk | runs | usual, s | nearest, s | its limit, s | of it |\n|---|---|---|---|---|---|\n${rows.slice(0, 15).map((r) => `| ${r.part > 0.75 ? `**${r.n}**` : r.n} | ${r.runs} | ${r.mid.toFixed(0)} | ${r.most.toFixed(0)} | ${r.limit} | ${(100 * r.part).toFixed(0)} % |`).join('\n')}\n`
console.log(out)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, out)
for (const r of rows.filter((r) => r.part > 0.75)) console.log(`${process.env.GITHUB_ACTIONS ? '::warning title=A walk near its limit::' : 'near its limit: '}${r.n}: ${r.most.toFixed(0)} of ${r.limit} s`)
