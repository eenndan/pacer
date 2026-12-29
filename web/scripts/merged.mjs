// What a run after a merge into web/main leaves out (SRV-94.10): `node scripts/merged.mjs <the last batch>` says `web=false` and so on, a line each, for .github/workflows/web.yml, and why on stderr.
// Each pull request was asked by all jobs that read what it changes, merged with web/main as it was then. The batch that takes web/main into main is asked by all of them again, on the very
// commit. In between they had run 30 times in 17 hours, for 2,254 minutes of machine out of 16,800, while pull requests waited for one; of seven that were red none was so because two merges did
// not go together. So a job is left out here if each pull request since the last batch had it well, or had no work for it. Merged over
// a red one, or not known: it is asked, and so it is after each merge until a batch has had it, for a run that was to ask it may have been replaced by the next. Never `online`: its longer
// walks go on a push alone.
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { what } from './what.mjs'

/** The jobs behind each answer of what.mjs. The contract is asked of the page's own store too, in `server-rest`. */
export const JOBS = { web: ['build', 'checks', 'smoke', 'safety', 'browsers'], core: ['core'], rest: ['server-rest', 'server-trouble'], contract: ['server-contract', 'server-rest'], server: ['server'] }
const base = (name) => name.replace(/ \(.*\)$/, '')
/** `merges`: for each of them the jobs of the newest run of its pull request, [{ name, conclusion }]; where there is none, what there would have been work for ({ web, core, … } of what.mjs): a change of
 *  documents or of the desktop alone has no run. What may be left out, and what may not for which reason. */
export function spared(merges) {
  const out = [], why = []
  for (const [part, jobs] of Object.entries(JOBS)) {
    const not = merges.length ? merges.flatMap((its, i) => {
      if (!Array.isArray(its)) return its[part] === false ? [] : [`${part}: no run of merge ${i + 1} is known`]
      // Where `what` did not come to its end, or the pull request was a draft, every job is "skipped", and none was asked.
      if (!its.some((x) => x.name === 'what' && x.conclusion === 'success')) return [`${part}: merge ${i + 1} was asked nothing`]
      // One that has no work is there once, by its bare name; one of many machines stands for itself.
      const bad = jobs.filter((j) => { const some = its.filter((x) => base(x.name) === j); return !some.length || some.some((x) => !['success', 'skipped'].includes(x.conclusion)) })
      return bad.length ? [`${part}: ${bad.join(', ')} not well in merge ${i + 1}`] : []
    }) : [`${part}: no merge is known`]
    if (not.length) why.push(...not)
    else out.push(part)
  }
  return { out, why }
}

const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim(), gh = (path) => JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', maxBuffer: 2 ** 26 }))
/** The merges since `from`, the newest last, each with the head it brought; null where one of the commits is no merge of two, or the way back is not known. */
function merged(from) {
  try {
    git('merge-base', '--is-ancestor', from, 'HEAD')
    const all = git('rev-list', '--first-parent', '--reverse', '--parents', `${from}..HEAD`).split('\n').filter(Boolean).map((l) => l.split(' '))
    return all.every((c) => c.length === 3) ? all.map(([at, , head]) => ({ at, head })) : null
  } catch { return null }
}
function jobsOf(head, repo) {
  try {
    const run = gh(`repos/${repo}/actions/workflows/web.yml/runs?head_sha=${head}&event=pull_request&per_page=1`).workflow_runs[0]
    if (run?.status !== 'completed') return null
    const { jobs, total_count } = gh(`repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`)
    return total_count === jobs.length ? jobs : null
  } catch (e) { console.error(`${head}: ${String(e.stderr ?? e.message).trim().slice(0, 200)}`); return null }
}
/** What a merge brought, by what.mjs; all of it where that cannot be told. */
function workOf(at) { try { return what(git('diff', '--no-renames', '--name-only', `${at}^1`, at).split('\n').filter(Boolean)) } catch { return {} } }
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const all = merged(process.argv[2]), { out, why } = spared((all ?? []).map(({ at, head }) => jobsOf(head, process.env.GITHUB_REPOSITORY ?? 'eenndan/pacer') ?? workOf(at)))
  console.error(`Since ${process.argv[2]}: ${all ? `the pull requests of ${all.map((m) => m.head.slice(0, 9)).join(', ') || 'nothing'}` : 'no plain row of merges'}. Left out, for each had it well: ${out.join(', ') || 'nothing'}.${why.length ? ` Asked: ${why.join('; ')}.` : ''}`)
  for (const p of out) console.log(`${p}=false`)
}
