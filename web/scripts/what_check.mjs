// what.mjs leaves out no job that has work: the ways a pull request goes, and what the server's own bundler says that it reads. And reads.mjs finds the walks that look at a change.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { deal } from '../../server/scripts/deal.mjs'
import { JOBS, spared } from './merged.mjs'
import { byFile, reads, within } from './reads.mjs'
import { reach, what } from './what.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
let bad = 0
const is = (name, files, jobs) => { const w = what(files), got = Object.keys(w).filter((k) => w[k]).join(' '); if (got !== jobs) { bad++; console.log(`FAIL ${name}: ${got || 'nothing'}, not ${jobs || 'nothing'}`) } }
is('words alone', ['changes/a.md', 'docs/DECISIONS.md', 'web/README.md'], '')
is('the server', ['server/src/limit.ts', 'changes/a.md'], 'rest server online')
is('what the contract asks the server with', ['server/scripts/contract.mjs'], 'rest contract server online')
is('a page', ['web/src/compare/ComparePage.css'], 'web rest online')
is('what the server takes from the pages', ['web/src/social/contracts.ts'], 'web rest contract server online')
is('... and at second hand', ['web/src/community/types.ts'], 'web rest contract server online')
is('a part of the online build that the contract has no use for', ['web/online/staff.tsx'], 'rest server online')
is('one that is gone', ['web/scripts/was-here.mjs'], 'web core rest contract server online')
is('the policy of the page', ['web/public/_headers'], 'web server online')
is('the online build', ['web/online/wire.ts'], 'rest contract server online')
is('an online walk', ['web/scripts/online/first.mjs'], 'online')
is('a walk of the app by itself', ['web/scripts/walks/home.mjs'], 'web')
is('what deals out both', ['web/scripts/edge-runner.mjs'], 'web online')
is('a recording that is made', ['web/scripts/make_line_film.py'], 'web online')
is('a plugin of the build', ['web/scripts/chunk-plugin.mjs'], 'web online')
is('the core', ['pacer/laps/laps.cpp'], 'web core')
is('the core as it is shipped', ['web/public/core.wasm'], 'web core online')
is('what everything is installed by', ['web/package-lock.json'], 'web rest server online')
is('the jobs themselves', ['.github/workflows/web.yml'], 'web core rest contract server online')
is('how they are chosen', ['web/scripts/what.mjs'], 'web core rest contract server online')

const made = await build({ entryPoints: [`${root}server/src/index.ts`], bundle: true, write: false, metafile: true, format: 'esm', platform: 'neutral', external: ['cloudflare:*', '@simplewebauthn/*', 'node:*'], logLevel: 'error', absWorkingDir: root, loader: { '.wasm': 'empty' } })
const found = reach(['server/src/index.ts']), missed = Object.keys(made.metafile.inputs).filter((f) => !f.includes('node_modules') && !found.has(f))
if (missed.length) { bad++; console.log(`FAIL the bundler reads what was not found: ${missed.join(' ')}`) }
// After a merge: what its pull request had well, and nothing else (merged.mjs).
const yml = readFileSync(`${root}.github/workflows/web.yml`, 'utf8'), named = [...yml.matchAll(/^  ([\w-]+):\n(?:    .*\n)*?    if: \$\{\{ (needs\.what\.outputs\..*) \}\}$/gm)].map((m) => [m[1], [...m[2].matchAll(/outputs\.(\w+)/g)].map((x) => x[1])])
for (const [job, parts] of named) if (job !== 'online' && !parts.some((p) => JOBS[p]?.includes(job))) { bad++; console.log(`FAIL ${job} goes by ${parts.join(' and ')}, and merged.mjs does not know it`) }
if (named.length < 10) { bad++; console.log(`FAIL only ${named.length} jobs of web.yml are read`) }
const well = ['what', ...Object.values(JOBS).flat()].map((name) => ({ name: name === 'smoke' ? 'smoke (1)' : name, conclusion: 'success' })), but = (name, conclusion) => [...well.filter((j) => j.name !== name), ...(conclusion ? [{ name, conclusion }] : [])]
const after = (name, merges, out) => { const got = spared(merges).out.join(' '); if (got !== out) { bad++; console.log(`FAIL after a merge, ${name}: ${got || 'nothing'} left out, not ${out || 'nothing'}`) } }
after('all well', [well], 'web core rest contract server')
after('one part of smoke red', [[...well, { name: 'smoke (2)', conclusion: 'failure' }]], 'core rest contract server')
after('a job that ran out of its time', [but('server-trouble', 'cancelled')], 'web core contract server')
after('the one that asks the contract of the page', [but('server-rest', 'failure')], 'web core server')
after('one that had no work', [but('core', 'skipped')], 'web core rest contract server')
after('one that is not there', [but('safety')], 'core rest contract server')
after('online red, which is asked in any case', [[...well, { name: 'online (1)', conclusion: 'failure' }]], 'web core rest contract server')
after('one whose `what` failed, and all else was skipped with it', [well.map(({ name }) => ({ name, conclusion: name === 'what' ? 'failure' : 'skipped' }))], '')
after('a draft', [well.map(({ name }) => ({ name, conclusion: 'skipped' }))], '')
after('two merges, the first over a red one', [but('server', 'failure'), well], 'web core rest contract')
after('two merges, one without a run that had work for the server', [well, { web: false, core: false, rest: true, contract: false, server: true }], 'web core contract')
after('one of documents alone', [well, { web: false, core: false, rest: false, contract: false, server: false }], 'web core rest contract server')
after('one of which nothing is known', [well, {}], '')
after('no merge', [], '')

// Two walks that were red on web/main alone, by what made them red (#1702, #1687); a third by its words.
const LONG = Object.fromEntries(['together', 'left', 'keep', 'pictures'].map((n) => [n, `web/scripts/online/${n}.mjs`])), found2 = (files) => reads(files, LONG).map((r) => r.name)
const holds = (name, ok, got) => { if (!ok) { bad++; console.log(`FAIL ${name}: ${JSON.stringify(got)}`) } }
let r = found2({ 'web/src/compare/Losses.tsx': [] })
holds('Compare is changed, and `together` opens it', r.includes('together') && !r.includes('keep'), r)
r = found2({ 'web/src/kit/toast.ts': [] })
holds('the line of news is changed, and `left` looks for it', r.includes('left') && !r.includes('keep'), r)
r = found2(byFile('diff --git a/web/src/kit/x.tsx b/web/src/kit/x.tsx\n--- a/web/src/kit/x.tsx\n+++ b/web/src/kit/x.tsx\n@@ -1 +0,0 @@\n-      <h2>Back up</h2><button>{`Back up ${n} laps`}</button>\n'))
holds('words that `keep` asks for are taken out', r.includes('keep'), r)
r = found2({ 'web/scripts/online/pictures.mjs': [], 'web/src/compare/Losses.tsx': [] })
holds('the walk itself is changed: before all others', r[0] === 'pictures', r)
holds('words about it alone, or a check', !found2({ 'docs/DECISIONS.md': ['Compare'], 'web/src/compare/level_check.ts': [] }).length, '')
r = within([{ name: 'a', much: 900 }, { name: 'b', much: 8 }, { name: 'c', much: 7 }, { name: 'd', own: true, much: 0 }], 100, (n) => ({ a: 60, b: 50, c: 40, d: 70 })[n]).map((x) => x.name).join('')
holds('as many as there is time for, and always one that is changed', r === 'acd', r)
// The server's parts, on as many machines as the workflow has for them: each file on exactly one, on every machine some of those that go alone.
const job = /\n  server:\n[\s\S]*?(?=\n  [\w-]+:\n)/.exec(yml)?.[0] ?? '', on = JSON.parse(/\n +part: (\[[\d, ]+\])/.exec(job)?.[1] ?? '[]')
const tries = readdirSync(`${root}server/scripts/try`).filter((f) => f.endsWith('.mjs')).sort(), dealt = on.map((n) => deal(tries, n, on.length)), whole = deal(tries)
holds('every file of server/scripts/try is on exactly one machine', on.length > 0 && dealt.flatMap((d) => [...d.alone, ...d.beside]).sort().join() === tries.join(), dealt)
holds('each has some that go alone and some that do not', dealt.every((d) => d.alone.length && d.beside.length), dealt)
holds('without a part it is all of them', [...whole.alone, ...whole.beside].sort().join() === tries.join(), whole)
holds('the job asks for its own part', job.includes('npm run try -- --part ${{ matrix.part }}/${{ strategy.job-total }}'), job)
holds('after a merge into web/main, and there alone, merged.mjs says what is left out', yml.includes(`if [ "$GITHUB_EVENT_NAME" = push ] && [ "$GITHUB_REF_NAME" = web/main ]; then\n            git fetch -q --depth 200 origin main && batch=$(git merge-base HEAD FETCH_HEAD) || batch=\n            node web/scripts/merged.mjs "$batch"`) && (yml.match(/=false/g) ?? []).length === 1, '')
// The job's own lines, on a history of its own as GitHub gets it, cut off: the merges since the last batch are found. On the first merge they were not, for the head before had been fetched anew.
{
  const dir = mkdtempSync(join(tmpdir(), 'pacer-what-')), far = join(dir, 'far'), near = join(dir, 'near'), sh = (cmd, cwd, env = {}) => execFileSync('bash', ['-ec', cmd], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: 'a@b', GIT_COMMITTER_NAME: 'a', GIT_COMMITTER_EMAIL: 'a@b', ...env } }).trim()
  mkdirSync(far)
  sh('git init -q -b main; git config uploadpack.allowAnySHA1InWant true; git commit -q --allow-empty -m 0; git checkout -q -b web/main; for i in 1 2 3; do git checkout -q -b s$i; git commit -q --allow-empty -m s$i; git checkout -q web/main; git merge -q --no-ff -m m$i s$i; [ $i != 1 ] || git branch -f main web/main; done', far)
  sh(`git init -q ${near}; cd ${near}; git remote add origin file://${far}; git fetch -q --depth 200 origin web/main; git checkout -q --detach FETCH_HEAD`, dir)
  const run = /\n      - id: what\n[\s\S]*?\n        run: \|\n([\s\S]*?)\n\n/.exec(yml)?.[1].replace(/^ {10}/gm, '') ?? '', from = run.split('\n').find((l) => l.includes('from=$BEFORE')) ?? 'false', batch = run.split('\n').find((l) => l.includes('batch=')) ?? 'false'
  const found = sh(`${from}\n${batch}\ngit rev-list --first-parent "$batch..HEAD" | wc -l; git merge-base --is-ancestor "$batch" HEAD && echo whole || true`, near, { GITHUB_EVENT_NAME: 'push', BEFORE: sh('git rev-parse HEAD^1', near) }).split(/\s+/).join(' ')
  holds('the job finds both merges since the last batch', found === '2 whole', found)
  rmSync(dir, { recursive: true, force: true })
}
if (!bad) console.log(`what: 20 ways, 14 merges, and all ${Object.keys(made.metafile.inputs).length} files of the server's bundle found; the walks that look at a change; ${tries.length} parts of the server on ${on.length} machines`)
process.exit(bad ? 1 : 0)
