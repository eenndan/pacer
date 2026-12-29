// what.mjs leaves out no job that has work: the ways a pull request goes, and what the server's own bundler says that it reads. And reads.mjs finds the walks that look at a change.
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { deal } from '../../server/scripts/deal.mjs'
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
// The server's parts, on as many machines as the workflow has for them: each file on exactly one, on every machine some of those that go alone; and a merge is let off by all of them, by name.
const yml = readFileSync(`${root}.github/workflows/web.yml`, 'utf8'), job = /\n  server:\n[\s\S]*?(?=\n  [\w-]+:\n)/.exec(yml)?.[0] ?? '', on = JSON.parse(/\n +part: (\[[\d, ]+\])/.exec(job)?.[1] ?? '[]')
const tries = readdirSync(`${root}server/scripts/try`).filter((f) => f.endsWith('.mjs')).sort(), dealt = on.map((n) => deal(tries, n, on.length)), whole = deal(tries)
holds('every file of server/scripts/try is on exactly one machine', on.length > 0 && dealt.flatMap((d) => [...d.alone, ...d.beside]).sort().join() === tries.join(), dealt)
holds('each has some that go alone and some that do not', dealt.every((d) => d.alone.length && d.beside.length), dealt)
holds('without a part it is all of them', [...whole.alone, ...whole.beside].sort().join() === tries.join(), whole)
holds('the job asks for its own part', job.includes('npm run try -- --part ${{ matrix.part }}/${{ strategy.job-total }}'), job)
const lets = (what, jobs) => { const l = yml.split('\n').find((x) => x.includes(`${what}=false; fi`)) ?? ''; holds(`a merge is let off \`${what}\` once all of it was well`, l.trim() === `if ${jobs.map((n) => `grep -qx ${/ /.test(n) ? `'${n}'` : n} <<< "$did"`).join(' && ')}; then ${what}=false; fi`, l) }
lets('server', on.map((n) => `server (${n})`))
// Every job that has its work by that word, whichever they are.
for (const what of ['rest', 'contract']) lets(what, [...yml.matchAll(/\n  ([\w-]+):\n    needs: what\n    if: ([^\n]*)/g)].filter((m) => m[2].includes(`needs.what.outputs.${what} `)).map((m) => m[1]))
if (!bad) console.log(`what: 20 ways, and all ${Object.keys(made.metafile.inputs).length} files of the server's bundle found; the walks that look at a change; ${tries.length} parts of the server on ${on.length} machines`)
process.exit(bad ? 1 : 0)
