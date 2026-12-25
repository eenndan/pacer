// Time of a check's own: `setTimeout`, animation frames (60 Hz) and `performance.now` go by it, and it goes on only while the check waits. So what is held
// about times does not depend on how busy the machine is, and is the same each time it is run.
const HZ = 60
/** Takes the page's clocks over; gives the way to wait. */
export function madeTime(): (ms: number) => Promise<void> {
  const due = new Map<number, { at: number; f: () => void }>(), g = globalThis as Record<string, unknown>, truly = setImmediate
  let now = 0, n = 0
  const put = (at: number, f: () => void): number => { due.set(++n, { at, f }); return n }
  g.setTimeout = (f: (...a: unknown[]) => void, ms = 0, ...a: unknown[]) => put(now + Math.max(0, ms), () => f(...a))
  g.requestAnimationFrame = (f: (t: number) => void) => put(((Math.floor((now * HZ) / 1000 + 1e-6) + 1) * 1000) / HZ, () => f(now))
  g.clearTimeout = g.cancelAnimationFrame = (id: number) => void due.delete(id)
  Object.defineProperty(performance, 'now', { value: () => now, configurable: true })
  return async (ms) => {
    for (const end = now + ms; ; ) {
      await new Promise((ok) => truly(ok))   // what was promised is kept before time goes on
      let next: [number, { at: number; f: () => void }] | null = null
      for (const x of due) if (!next || x[1].at < next[1].at) next = x
      if (!next || next[1].at > end) { now = end; return }
      due.delete(next[0])
      now = Math.max(now, next[1].at)
      next[1].f()
    }
  }
}
