// The page the server hands out (web/dist-online), built where something of it changed since: for dev.mjs and update.mjs. True: it was built now.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('..', import.meta.url)), web = join(here, '../web')
/** When something the page is built from was changed last: every file and folder of web/ but what is made there, and of our own src/, which it takes its questions from (a folder too, for what was taken out
 *  of it leaves no other sign). By when it came to be so on this disk (ctime): a copy may bring an older date along. */
const MADE = /^(node_modules|dist.*|docs)$/
const changed = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((n, f) => (MADE.test(f.name) || (f.isDirectory() && f.name[0] === '.') ? n : Math.max(n, f.isDirectory() ? changed(join(dir, f.name)) : statSync(join(dir, f.name)).ctimeMs)), dir === web ? 0 : statSync(dir).ctimeMs)
const built = join(here, '.wrangler/page-built'), index = join(web, 'dist-online/index.html'), packages = join(web, 'node_modules/.package-lock.json')
/** What else it goes by: the page that lies there, whoever built it, what is in web/ itself, and what is said to the build. */
const beside = () => JSON.stringify([web, statSync(index).mtimeMs, readdirSync(web).filter((f) => !MADE.test(f)).sort(), Object.entries(process.env).filter(([k]) => k.startsWith('VITE_')).sort()])
/** The page as it was built last is the page there is: twenty seconds that every start took. */
const same = () => { try { const was = JSON.parse(readFileSync(built, 'utf8')); return was.beside === beside() && Math.max(changed(web), changed(join(here, 'src')), statSync(packages).ctimeMs) < was.at } catch { return false } }
/** `asBuilt`: the one that is there does. `quiet`: what the build says is shown only where it fails. */
export function page(asBuilt = false, env = process.env, quiet = false) {
  if (existsSync(index) && (asBuilt || same())) return false
  const at = Date.now()   // what is saved while it is being built is not in it
  rmSync(built, { force: true })
  const r = spawnSync(process.execPath, ['online/build.mjs'], { cwd: web, env, stdio: ['ignore', 'ignore', quiet ? 'pipe' : 'inherit'], encoding: 'utf8' })
  if (r.error) console.error(`The page could not be built: ${r.error.message}`)   // not even begun: that ended without a word
  else if (r.status !== 0 && quiet) console.error(r.stderr)
  if (r.status !== 0) throw Object.assign(new Error('The page could not be built.'), { status: r.status || 1 })
  mkdirSync(join(here, '.wrangler'), { recursive: true })
  writeFileSync(built, JSON.stringify({ at, beside: beside() }))
  return true
}
