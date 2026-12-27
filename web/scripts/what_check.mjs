// what.mjs leaves out no job that has work: the ways a pull request goes, and what the server's own bundler says that it reads.
import { build } from 'esbuild'
import { reach, what } from './what.mjs'

const root = new URL('../..', import.meta.url).pathname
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
if (!bad) console.log(`what: 20 ways, and all ${Object.keys(made.metafile.inputs).length} files of the server's bundle found`)
process.exit(bad ? 1 : 0)
