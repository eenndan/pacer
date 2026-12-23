// How the edge cases run (WEB-130); what they check is edge-cases.mjs. That file is started once by hand (the parent: this
// file's `runAll`) and once per worker (`serve`). The parent holds the list, the one `vite preview` and the one directory
// of recordings; a worker holds a browser of its own, asks for a case, and answers with what it said.
//
//   --jobs N      N workers side by side (1 without it, in the file's order). The longest case goes first, by the seconds
//                 in edge-times.json; one that file does not know is taken for DEFAULT_S, so a new case needs no entry.
//   --shard I/N   the I-th of N parts of the chosen cases, filled by the same seconds: every case is in exactly one.
//   --list        prints what would run, and runs nothing.
//   --record      writes the seconds of the cases that passed to edge-times.json (on Linux: to edge-times-linux.json).
//
// SERIAL's cases hold a time to a tight limit (long tasks, first frames, frames late): they run after all the others, one
// at a time. One with room to spare is not here (an export that must beat real time does so 30 times over).
// The run fails unless each planned case has exactly one answer, whatever became of its worker.

import { execFileSync, fork } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DEFAULT_S = 8
// WEB-174: a worker's cases before another takes over, with a browser of its own.
const EACH = Number(process.env.PACER_EDGE_EACH ?? 25)
const TIMES = new URL('./edge-times.json', import.meta.url)
// The seconds are a Mac's. A runner with no video chip encodes and decodes in software, and there some cases take five times as long: those
// are in this file too, with the seconds GitHub's runner took (WEB-163), or one part of the suite would get card-clip as if it were short.
const LINUX_TIMES = new URL('./edge-times-linux.json', import.meta.url)
const SERIAL = new Set(['report-save', 'seek-ruler', 'play-pass', 'home-drop-during-feed', 'social-video',
  'social-side-by-side', 'watch-feed', 'watch-video'])
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
const readTimes = (from = TIMES) => { try { return JSON.parse(readFileSync(from, 'utf8')) } catch (e) { if (e.code === 'ENOENT') return {}; throw e } }

/** WEB-174: ends a process and all it started: asked first, so that it closes its browser and takes the profile off the disk. A worker
 *  killed outright left both the servers a case had started and Playwright's profile; one whose parent was killed, the preview server too. */
const under = (pid) => { try { return execFileSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' }).trim().split('\n').map(Number) } catch { return [] } }
async function stop(p, ms = 5000) {
  const left = under(p.pid), gone = p.exitCode !== null || p.signalCode !== null ? null : new Promise((ok) => p.once('exit', ok))
  p.kill('SIGTERM')
  let timer
  if (gone && !(await Promise.race([gone.then(() => true), new Promise((ok) => { timer = setTimeout(ok, ms, false) })]))) p.kill('SIGKILL')
  clearTimeout(timer)
  for (const pid of left) for (const to of [-pid, pid]) try { process.kill(to, 'SIGKILL') } catch { /* gone, or no group of its own */ }
}

/** The runner's own options out of `args`; the rest are edge-cases.mjs's. */
export function options(args) {
  const o = { jobs: 1, shard: null, list: args.includes('--list'), record: args.includes('--record') }
  const after = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null)
  if (args.includes('--jobs')) o.jobs = Number(after('--jobs'))
  if (!Number.isInteger(o.jobs) || o.jobs < 1) throw new Error('--jobs takes a whole number from 1')
  if (args.includes('--shard')) {
    const m = /^(\d+)\/(\d+)$/.exec(after('--shard') ?? '')
    if (!m || +m[1] < 1 || +m[1] > +m[2]) throw new Error('--shard takes I/N, 1 ≤ I ≤ N')
    o.shard = [+m[1], +m[2]]
  }
  return o
}

/** `names` dealt into `n` parts of about the same length: the longest first, each to the part with least so far. */
export function deal(names, n, secs) {
  const parts = Array.from({ length: n }, () => ({ s: 0, names: [] }))
  for (const name of [...names].sort((a, b) => secs(b) - secs(a) || (a < b ? -1 : 1))) {
    const p = parts.reduce((a, b) => (b.s < a.s ? b : a))
    p.names.push(name)
    p.s += secs(name)
  }
  return parts.map((p) => p.names)
}

/** The parent: runs the chosen cases; resolves to the exit code. `script` is edge-cases.mjs, `preview` its server. */
export async function runAll({ script, names, only, repeat, throttle, preview, env, o }) {
  const linux = process.platform === 'linux', own = readTimes(linux ? LINUX_TIMES : TIMES), times = linux ? { ...readTimes(), ...own } : own, secs = (n) => times[n] ?? DEFAULT_S
  const unknown = [...(only ?? [])].filter((n) => !names.includes(n))
  if (unknown.length) throw new Error(`no such case: ${unknown.join(', ')}`)
  for (const n of SERIAL) if (!names.includes(n)) throw new Error(`edge-runner.mjs's SERIAL names ${n}, which is no case`)
  const chosen = names.filter((n) => !only || only.has(n))
  // The timed cases are dealt first and on their own, so that no part gets them all.
  const mine = o.shard ? new Set([true, false].flatMap((t) => {
    const parts = deal(chosen.filter((n) => SERIAL.has(n) === t), o.shard[1], secs)
    return parts[t ? o.shard[0] - 1 : o.shard[1] - o.shard[0]]
  })) : null
  const planned = chosen.filter((n) => !mine || mine.has(n)).flatMap((name) => Array.from({ length: repeat }, () => ({ name, answers: 0 })))
  const alone = o.jobs > 1 ? planned.filter((u) => SERIAL.has(u.name)) : []
  const side = planned.filter((u) => !alone.includes(u))
  if (o.jobs > 1) side.sort((a, b) => secs(b.name) - secs(a.name))
  const what = `${planned.length} run(s) of ${new Set(planned.map((u) => u.name)).size} of ${names.length} cases${o.shard ? `, part ${o.shard.join(' of ')}` : ''}`
  if (o.list) {
    for (const u of planned) console.log(u.name)
    console.log(`${what}: ${side.length} side by side, ${alone.length} alone, about ${Math.round(planned.reduce((s, u) => s + secs(u.name), 0))} s of cases`)
    return 0
  }

  const t0 = Date.now(), done = [], workers = new Set()
  const tmp = mkdtempSync(join(tmpdir(), 'pacer-edge-'))
  let site = null, made = 0
  const clean = async () => {
    await Promise.all([...workers].map((w) => stop(w)))
    site?.server.kill()
    rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  for (const [sig, code] of [['SIGINT', 130], ['SIGTERM', 143]]) process.once(sig, () => void clean().finally(() => process.exit(code)))
  const answer = (u, ms, ok, said) => {
    u.answers++
    done.push({ name: u.name, ms, ok })
    console.log(`${ok ? 'ok    ' : 'FAIL  '}${u.name}: ${said} [${(ms / 1000).toFixed(1)} s]`)
  }

  /** One worker, from the first case of `queue` until it is empty. One that dies fails its case, and another goes on. */
  async function work(queue) {
    while (queue.length) {
      const dir = join(tmp, `w${++made}`)
      mkdirSync(dir)
      const w = fork(script, process.argv.slice(2), { silent: true, env: { ...process.env, ...env, PACER_EDGE_WORKER: JSON.stringify({ url: site.url, fixtures: join(tmp, 'fixtures'), tmp: dir, server: site.server.pid, all: tmp }) } })
      workers.add(w)
      let heard = '', tell = null
      w.on('error', () => {})   // a message to one that has just died: `gone` says so
      for (const s of [w.stdout, w.stderr]) s.on('data', (d) => { heard += d })
      const gone = new Promise((ok) => w.once('exit', (code, sig) => ok({ gone: sig ?? `exit ${code}` })))
      w.on('message', (m) => tell?.(m))
      const next = (ms) => Promise.race([new Promise((ok) => { tell = ok }), gone, ...(ms ? [wait(ms).then(() => ({ late: true }))] : [])])
      // What a case printed is shown with its answer, not between the lines of another worker's.
      const print = () => { if (heard.trim()) console.log(heard.trimEnd()); heard = '' }
      let m = await next()
      const started = !m.gone
      for (let left = EACH; !m.gone && queue.length && left; left--) {
        const u = queue.shift(), from = Date.now(), limit = 600_000 * Math.max(1, throttle)
        const said = next(limit)
        w.send({ run: u.name }, () => {})
        m = await said
        await wait(20)   // the pipe may be behind the message
        print()
        if (m.late) { await stop(w); m = await gone; answer(u, limit, false, `no end after ${limit / 1000} s`) }
        else if (m.gone) answer(u, Date.now() - from, false, `its worker died (${m.gone})`)
        else answer(u, m.ms, m.ok, m.said)
      }
      if (!m.gone) {
        w.send({ end: true }, () => {})
        if ((await Promise.race([gone, wait(10_000)])) === undefined) await stop(w, 0)
      } else {
        print()
        // One that never got as far as asking for a case will not the next time either.
        if (!started) throw new Error(`a worker did not start (${m.gone})`)
      }
      await gone
      workers.delete(w)
    }
  }

  try {
    mkdirSync(join(tmp, 'fixtures'))
    site = await preview()
    await Promise.all(Array.from({ length: Math.min(o.jobs, side.length) }, () => work(side)))
    await work(alone)
  } finally {
    await clean()
  }

  const failed = done.filter((d) => !d.ok), off = planned.filter((u) => u.answers !== 1)
  const total = done.reduce((s, d) => s + d.ms, 0)
  const slowest = [...done].sort((a, b) => b.ms - a.ms).slice(0, 10)
  if (done.length > 1) console.log(`\nslowest: ${slowest.map((d) => `${d.name} ${(d.ms / 1000).toFixed(1)}`).join(', ')} s`)
  console.log(`${what}: ${done.length} answered, ${off.length ? `NOT exactly once: ${off.map((u) => u.name).join(', ')}` : 'each exactly once'}; ` +
    `${(total / 1000).toFixed(0)} s of cases in ${((Date.now() - t0) / 1000).toFixed(0)} s with ${o.jobs} job(s)`)
  if (o.record) {
    for (const n of Object.keys(own)) if (!names.includes(n)) delete own[n]
    for (const d of done) if (d.ok) own[d.name] = Math.round(d.ms / 100) / 10
    writeFileSync(linux ? LINUX_TIMES : TIMES, `${JSON.stringify(Object.fromEntries(Object.entries(own).sort(([a], [b]) => (a < b ? -1 : 1))), null, 1)}\n`)
  }
  console.log(failed.length ? `${failed.length} case(s) failed: ${[...new Set(failed.map((d) => d.name))].join(', ')}` : 'all cases passed')
  return failed.length || off.length ? 1 : 0
}

/** A worker's side: `run(name)` for each case the parent sends; it throws, or resolves to the case's line. */
export async function serve(run, close) {
  // The parent is gone, killed outright: nobody else stops its server or takes its directory away. (The exit ends Playwright's browser.)
  process.once('disconnect', () => {
    const { server, all } = JSON.parse(process.env.PACER_EDGE_WORKER)
    for (const pid of [server, ...under(process.pid)]) try { process.kill(pid) } catch { /* another worker was first */ }
    rmSync(all, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    process.exit(1)
  })
  await new Promise((ok) => {
    process.on('message', async (m) => {
      if (m.end) return ok()
      const t0 = Date.now()
      const r = await run(m.run).then((said) => ({ ok: true, said: String(said) }), (e) => ({ ok: false, said: explain(e) }))
      process.send({ ...r, ms: Date.now() - t0 })
    })
    process.send({ ready: true })
  })
  await close()
  process.exit(0)
}

/** A failure as lines: what it said, what Playwright was waiting for, and the line of edge-cases.mjs it happened on with
 *  the lines that led there. "Timeout 30000ms exceeded" alone names none of them. */
export function explain(e) {
  let root = e
  while (root.cause instanceof Error) root = root.cause
  const plain = (s) => String(s ?? '').replace(/\x1b\[[0-9;]*m/g, '')
  const out = [plain(e.message).split('\n')[0]]
  const log = plain(root.message).split(/\nCall log:\n/)[1]
  const lines = [...new Set((log ?? '').split('\n').map((x) => x.trim()).filter(Boolean))]
  // A click that something covers says so further down.
  for (const l of [...lines.slice(0, 5), ...lines.slice(5).filter((x) => /intercepts pointer|outside of the viewport/.test(x)).slice(0, 2)]) out.push(l.slice(0, 240))
  const src = readFileSync(new URL('./edge-cases.mjs', import.meta.url), 'utf8').split('\n')
  const seen = new Set()
  for (const f of plain(root.stack).split('\n')) {
    const m = /^\s+at (?:async )?(?:(\S+) .*?)?\(?(?:file:\/\/)?[^\s(]*edge-cases\.mjs:(\d+):(\d+)\)?$/.exec(f)
    if (!m || /^(expect|step|runCase)$/.test(m[1] ?? '') || seen.has(m[2]) || seen.size === 3) continue
    seen.add(m[2])
    const text = src[m[2] - 1] ?? '', lead = text.length - text.trimStart().length, from = text.length - lead <= 200 ? lead : Math.max(lead, m[3] - 80)
    out.push(`${seen.size === 1 ? 'at' : 'from'} line ${m[2]}: ${from > lead ? '…' : ''}${text.slice(from, from + 200)}`)
  }
  for (const l of e.beside ?? []) out.push(l.slice(0, 240))
  return out.join('\n        ')
}

/** A recording, made by the first worker that needs it; the others wait for that one's. */
export function shared(dir, name, make) {
  const file = join(dir, `${name}.json`), lock = join(dir, `${name}.lock`)
  const read = (f) => { try { return readFileSync(f, 'utf8') } catch (e) { if (e.code === 'ENOENT') return null; throw e } }
  for (const until = Date.now() + 300_000; ;) {
    const there = read(file)
    if (there) return JSON.parse(there)
    try {
      mkdirSync(lock)
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
      if (Date.now() > until) throw new Error(`the recording "${name}" was not made in 300 s`)
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
      continue
    }
    try {
      if (!read(file)) {   // made between the look and the lock
        writeFileSync(`${file}.part`, JSON.stringify(make()))
        renameSync(`${file}.part`, file)
      }
    } finally {
      rmSync(lock, { recursive: true, force: true })
    }
  }
}
