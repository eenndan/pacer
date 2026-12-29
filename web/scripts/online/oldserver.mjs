// A checkout as somebody has it who runs their own server, at an older commit, in a temporary folder with a port of its own; and its way to this version, by `npm run update` (docs/DEPLOY.md, section 7). For updates.mjs and updates-lap.mjs.
import { createHash } from 'node:crypto'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Which build a page is of: by its first file, and by its map of all the others (map-plugin.mjs), as the first has a new name only where it has changed itself. */
export const whichBuild = (html) => { const first = /assets\/index-[\w-]+\.js/.exec(html)?.[0], map = /\}\("([^"]+)"\.split/.exec(html)?.[1]; return first && `${first}${map ? ` ${createHash('sha256').update(map).digest('hex').slice(0, 8)}` : ''}` }
export const wait = (ms) => new Promise((r) => setTimeout(r, ms))
export const until = async (f, ms = 20_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(200)) if (await f().catch(() => false)) return true; return false }
export async function oldServer(commit) {
  const root = fileURLToPath(new URL('../../..', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'pacer-updates-')), theirs = join(dir, 'pacer'), state = join(dir, 'state'), copies = join(dir, 'copies')
  const git = (at, ...a) => execFileSync('git', ['-C', at, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  const port = await new Promise((yes) => { const x = createServer().listen(0, '127.0.0.1', () => { const { port: p } = x.address(); x.close(() => yes(p)) }) }), BASE = `http://localhost:${port}`
  let server = null, log = ''
  const start = async () => {
    const p = server = spawn(process.execPath, ['scripts/dev.mjs', '--port', `${port}`, '--state', state], { cwd: join(theirs, 'server'), stdio: ['ignore', 'pipe', 'pipe'] })
    log = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (b) => (log += b))
    if (!await until(async () => { if (p.exitCode !== null) throw new Error(log); return /Ready on/.test(log) && (await fetch(BASE)).ok }, 300_000)) throw new Error(log.slice(-2000))
  }
  const stop = () => new Promise((yes) => { if (!server || server.exitCode !== null) return yes(); server.once('exit', yes); server.kill('SIGTERM') })
  const npm = (...a) => { const r = spawnSync('npm', ['run', '-s', 'update', '--', ...a, '--state', state, '--copies', copies], { cwd: join(theirs, 'server'), encoding: 'utf8' }); console.log((r.stdout + r.stderr).trimEnd().replace(/^/gm, '     | ')); npm.said = r.stdout + r.stderr; return r.status }
  /** The page that is built there. */
  const built = () => whichBuild(readFileSync(join(theirs, 'web/dist-online/index.html'), 'utf8'))
  /** What a camera would have written, by itself: its laps, in `to`. */
  const films = (to, laps = 3) => execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', 'import sys; sys.path.insert(0, sys.argv[1])\nfrom studio.dev import synth_gopro as sg\nf = sys.argv[3]\nif not f:\n import imageio_ffmpeg; f = imageio_ffmpeg.get_ffmpeg_exe()\nfor p in sg.generate(sys.argv[2], laps=int(sys.argv[4]), chapters=1, ffmpeg=f).paths: print(p)', root, join(dir, to), process.env.PACER_FFMPEG ?? '', `${laps}`], { encoding: 'utf8' }).trim().split('\n')
  const end = async () => { await stop(); if (process.argv.includes('--keep')) console.log(`     kept: ${dir}`); else rmSync(dir, { recursive: true, force: true }) }
  execFileSync('git', ['clone', '-q', '--no-hardlinks', root, theirs], { stdio: 'ignore' })
  const now = git(root, 'rev-parse', 'HEAD')
  git(theirs, 'checkout', '-q', '-B', 'mine', commit)
  for (const p of ['web', 'server']) cpSync(join(root, p, 'node_modules'), join(theirs, p, 'node_modules'), { recursive: true, verbatimSymlinks: true })
  console.log(`     ${git(theirs, 'log', '-1', '--format=%h of %cs')} at ${BASE}`)
  /** As `git pull` leaves it. */
  const pull = () => git(theirs, 'reset', '-q', '--hard', now)
  return { root, dir, theirs, BASE, git, start, stop, npm, built, films, pull, end, log: () => log }
}
