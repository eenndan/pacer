// By itself: what use.ts has goes with the workspace too, which has no room for it.
/** Asked until there is an answer: without one again after 5, 10, 20 s and so on, a minute at the most, or as soon as the line is back. Nor is there one where
 *  the file of the worker that lays laps over each other did not come. `refused`: any other fault. Returns what ends it. */
export function askUntil(ask: () => Promise<void>, refused: (e: unknown) => void): () => void {
  let on = true, timer = 0, next = 5000
  const go = () => {
    clearTimeout(timer)
    removeEventListener('pacer:back', go)
    ask().catch((e: unknown) => {
      if (!on) return
      if ((e as { code?: string }).code !== 'unavailable' && !/worker did not start/.test(String(e))) return refused(e)   // compare/ask.ts, social/askCorners.ts
      timer = window.setTimeout(go, next)
      next = Math.min(2 * next, 60_000)
      addEventListener('pacer:back', go)
    })
  }
  go()
  return () => { on = false; clearTimeout(timer); removeEventListener('pacer:back', go) }
}
