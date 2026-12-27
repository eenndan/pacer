// What holds a page up (SRV-96): a walk that stands still at a click says only that it did. Kept for as long as the walk goes on, and said in a few lines at its end, well or not:
//   the longest waits for a turn, with what ran then (a frame's own work, a timer, a press; or none of them: then the browser's, its style, layout and paint, or its wait for the picture)
//   · frames in each second · what came late over the line · where each film stands · on Linux, what each kind of thread on the machine took of a core.
// Works in Chrome, WebKit and Firefox: nothing is asked of the browser that one of them lacks (WebKit tells of no long task).
//
//   const tell = await held(page); try { … } finally { console.log(await tell()) }

import { readFileSync, readdirSync } from 'node:fs'

/** In the page, before its own scripts. Counted from the page's beginning; a reload begins anew. */
const watch = () => {
  const now = () => performance.now(), P = window.__held = { waits: [], frames: [], work: {} }
  let ran = [], beat = now()
  const later = window.setTimeout.bind(window), raf = window.requestAnimationFrame.bind(window)
  // Every 20 ms, if it is let: what is over 200 is a press that was not answered in time.
  const turn = () => { const t = now(), late = t - beat - 20; if (late > 200) P.waits.push([Math.round(beat), Math.round(late), ran.filter((r) => r[1] > 20).map(([k, ms]) => `${k} ${Math.round(ms)}`).join(', ')]); ran = []; beat = t; later(turn, 20) }
  later(turn, 20)
  let within = false
  const timed = (kind, f) => typeof f !== 'function' ? f : function (...a) {
    if (within) return f.apply(this, a)
    within = true
    const t = now()
    try { return f.apply(this, a) } finally { within = false; const ms = now() - t, w = P.work[kind] ??= [0, 0]; w[0] += ms; w[1] = Math.max(w[1], ms); ran.push([kind, ms]) }
  }
  window.requestAnimationFrame = (f) => raf(timed('frame', f))
  window.setTimeout = (f, ...a) => later(timed('timer', f), ...a)
  const port = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage')   // React's own turns
  Object.defineProperty(MessagePort.prototype, 'onmessage', { ...port, set(f) { port.set.call(this, timed('react', f)) } })
  const count = () => { P.frames.push(now()); raf(count) }
  raf(count)
}
const told = () => {
  const P = window.__held, n = Math.ceil(performance.now() / 1000), per = Array(n).fill(0)
  for (const t of P.frames) per[Math.floor(t / 1000)]++
  return {
    waits: [...P.waits].sort((a, b) => b[1] - a[1]).slice(0, 6), many: P.waits.length, per, work: Object.entries(P.work).map(([k, [ms, worst]]) => `${k} ${Math.round(ms)} (worst ${Math.round(worst)})`),
    late: performance.getEntriesByType('resource').filter((r) => r.duration > 500).sort((a, b) => b.duration - a.duration).slice(0, 4).map((r) => `${r.name.split('/').pop().slice(0, 40)} ${Math.round(r.duration)}`),
    films: [...document.querySelectorAll('video')].map((v) => `${v.currentTime.toFixed(1)} s, ready ${v.readyState}${v.paused ? ', at rest' : ''}`),
  }
}

/** ms of processor so far, of each thread on this machine: a browser's processes have other names in each build. */
function threads() {
  const all = new Map()
  let pids = []
  try { pids = readdirSync('/proc').filter((p) => /^\d+$/.test(p)) } catch { return all }
  for (const p of pids) try {
    const of = readFileSync(`/proc/${p}/comm`, 'utf8').trim()
    for (const t of readdirSync(`/proc/${p}/task`)) {
      const s = readFileSync(`/proc/${p}/task/${t}/stat`, 'utf8'), end = s.lastIndexOf(')'), f = s.slice(end + 2).split(' '), name = s.slice(s.indexOf('(') + 1, end).replace(/[-:# ]*\d+$/, '')
      all.set(`${p}/${t}`, [name === of ? of : `${of}/${name}`, (Number(f[11]) + Number(f[12])) * 10])
    }
  } catch { /* gone meanwhile */ }
  return all
}
/** What each kind took since `had`, % of a core. By thread and only then by name: a browser beside this one that closed took its hours out of the sum, and nothing was left. */
function since(had, ms) {
  const by = new Map()
  for (const [id, [name, v]] of threads()) by.set(name, (by.get(name) ?? 0) + v - (had.get(id)?.[1] ?? 0))
  return [...by].map(([k, v]) => [k, Math.round(v / ms * 100)]).filter(([, v]) => v > 1).sort((a, b) => b[1] - a[1]).slice(0, 12)
}

export async function held(page) {
  await page.addInitScript(watch)
  const from = Date.now(), had = threads()
  return async () => {
    const ms = Date.now() - from, cpu = since(had, ms)
    // A page that gives no turn even now says so, and the threads say why.
    const p = await Promise.race([page.evaluate(told), new Promise((ok) => setTimeout(ok, 15_000))]).catch(() => null)
    return [
      p ? `waits over 200 ms: ${p.many}${p.waits.map(([at, long, by]) => `\n          at ${(at / 1000).toFixed(1)} s ${long} ms: ${by || 'no script of the page’s'}`).join('')}` : 'it gave no turn for 15 s more',
      ...(p ? [`frames, second by second: ${p.per.join(' ')}`, `script, ms: ${p.work.join(', ')}`, `over the line for more than 500 ms: ${p.late.join(', ') || 'nothing'}`, `films: ${p.films.join(' · ') || 'none'}`] : []),
      `threads, % of a core over ${(ms / 1000).toFixed(0)} s: ${cpu.map(([k, v]) => `${k} ${v}`).join(', ') || 'not to be had here'}`,
    ].map((l) => `        held: ${l}`).join('\n')
  }
}
