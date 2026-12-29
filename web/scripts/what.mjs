// Which jobs of .github/workflows/web.yml there is work for (SRV-94): the changed files on stdin, a line each; `job=true` or `false` out, a line each.
//   git diff --no-renames --name-only origin/web/main... | node scripts/what.mjs
// A job is left out only where none of the files is one it reads. What the server takes from the pages, and the walks from the scripts, is found by going through their imports as they
// stand, not by a list that somebody would have to keep. Whatever else is in web/ counts for the page.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../..', import.meta.url))
const all = (dir, ends = /\.(m?[jt]s|tsx)$/) => readdirSync(join(root, dir), { recursive: true }).map((f) => join(dir, String(f))).filter((f) => ends.test(f) && !f.includes('node_modules'))
/** These files, and every one that is named in them by the way to it, and so on. Any string that leads to a file counts: an import, a type, `new URL('…', import.meta.url)`. */
export function reach(from) {
  const seen = new Set(from)
  for (const f of seen) {
    if (!/\.(m?[jt]s|tsx)$/.test(f)) continue
    for (const [, to] of readFileSync(join(root, f), 'utf8').matchAll(/['"`](\.\.?\/[^'"`?\n]+)/g)) {
      const at = join(root, dirname(f), to), is = [at, `${at}.ts`, `${at}.tsx`, `${at}.mjs`, `${at}.js`, join(at, 'index.ts'), join(at, 'index.tsx')].find((p) => existsSync(p) && statSync(p).isFile())
      if (is) seen.add(relative(root, is))
    }
  }
  return seen
}

/** What only words about it change: no job reads them, but `text` (changes/). */
const WORDS = /^(docs|changes)\/|(^|\/)(README|CHANGELOG|AGENTS)\.md$/
/** The app with a server behind it, and what walks it: nothing of the app that stays on the machine. */
const ONLINE = /^web\/(online\/|scripts\/online(\/|\.mjs$))/

export function what(files) {
  const some = files.filter((f) => !WORDS.test(f)), has = (is) => some.some((f) => (is instanceof RegExp ? is.test(f) : is(f)))
  // What is gone is in nobody's imports any more, though somebody may still ask for it (a move is named by both its places: `git diff --no-renames`).
  const gone = (f) => /\.(m?[jt]s|tsx)$/.test(f) && /^(web|server)\//.test(f) && !existsSync(join(root, f))
  if (has(/^\.github\/workflows\/web\.yml$|^web\/scripts\/what\.mjs$/) || has(gone)) return { web: true, core: true, rest: true, contract: true, server: true, online: true }
  const installs = /^web\/package(-lock)?\.json$/, contract = reach(['web/scripts/social-contract.mjs', 'web/scripts/contract/page.ts']), serves = reach([...all('server/src'), ...all('server/scripts')])
  const walks = reach([...all('web/scripts/online'), 'web/scripts/online.mjs', 'web/vite.config.ts', ...all('web/online')])
  return {
    // The page that keeps everything on the machine: build, checks, smoke, safety, browsers.
    web: has((f) => /^pacer\//.test(f) || (/^web\//.test(f) && !ONLINE.test(f))),
    // core.wasm from its sources.
    core: has(/^pacer\/|^web\/core\/|^web\/public\/core\.wasm$/),
    // The types of the server and of the online build, and its words put in place of the pages'.
    rest: has((f) => /^(server|web\/online|web\/src)\//.test(f) || installs.test(f)),
    // The social contract asked of the app's own store: its page (contract/page.ts, opened by its address and not by an import) has the online client and some of the server in it.
    contract: has((f) => contract.has(f)),
    // Every part of the server asked, and the policy its page comes with: of the pages, what it takes from them.
    server: has((f) => /^(server|web\/online)\//.test(f) || installs.test(f) || /^web\/(index\.html|vite\.config\.ts|public\/_headers|scripts\/csp-plugin\.mjs)$/.test(f) || (/^web\//.test(f) && serves.has(f))),
    // The app with a server behind it, walked: the pages whole, and of the scripts those it is made and walked with.
    online: has((f) => /^server\//.test(f) || (/^web\//.test(f) && (!/^web\/scripts\//.test(f) || ONLINE.test(f) || walks.has(f) || f.endsWith('.py')))),
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) for (const [k, v] of Object.entries(what(readFileSync(0, 'utf8').split('\n').filter(Boolean)))) console.log(`${k}=${v}`)
