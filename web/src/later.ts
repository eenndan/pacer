// What the page fetches for later, once it has what it is there for (main.ts asks for this file after the first paint).
import demoUrl from './demo/demo.bin?url'

/** SRV-92: `fn` once nothing of the page is still coming and no film of it still loads (twice, a second apart), or 40 s have gone. On a line of 1.6 Mbit/s the
 *  app's 660 other files, asked for as soon as something was drawn, took the line from the page and its film. The analysis waits for none of this. */
const marked = (name: string): boolean => performance.getEntriesByName(`pacer:${name}`).length > 0
function calm(fn: () => void): void {
  const end = performance.now() + 40_000
  let still = 0
  const look = () => {
    // `data-coming`: a film whose address is not here yet (kit/Media.tsx).
    // SRV-100: a recording being opened needs its worker and its first page from the same line (app/boot.ts `settled`).
    const opens = marked('drop') && !marked('settled')
    const busy = opens || !document.querySelector('main.soc') || document.querySelector('main.soc :is([aria-busy=true], [data-coming])') || [...document.querySelectorAll('video')].some((v) => v.networkState === 2 && v.currentSrc.startsWith('http'))
    still = busy ? 0 : still + 1
    if ((!opens && !/social|home/.test(document.body.className)) || still > 1 || performance.now() > end) fn()
    else setTimeout(look, 1000)
  }
  look()
}

interface Line extends EventTarget { saveData?: boolean; effectiveType?: string; downlink?: number }
/** Mbit/s: of less the pages and their films need all. */
const NARROW = 2
/** Whether the line is a slow one, by what this page got over it. 100 KB in a row that came in the time of a good line say no, whatever else they waited for, and so do 20 in that of a far better one, twice (a server at work at each of a hundred small files made a slow line of a quick one); 100 KB that took longer say yes if something was
 *  coming nearly all that while: with gaps it was the server's work, or a reader who reads. Undefined: neither. No films: a player takes them as it needs them. Not by the browser's own figure: a Chrome that has
 *  measured nothing yet says 1.3 to 1.6 on any line. */
function slowLine(): boolean | undefined {
  const all = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((x) => x.transferSize > 0 && !/video|audio/.test(x.initiatorType)).sort((x, y) => x.responseStart - y.responseStart)
  let is: boolean | undefined, burst = Infinity
  for (let i = 0; i < all.length; i++) {
    const from = all[i]!.responseStart, quick = (mbit: number) => (bytes * 8) / (end - from) / 1000 >= mbit
    let bytes = 0, ms = 0, end = from
    for (let k = i; k < all.length && bytes < 100_000; k++) {
      const x = all[k]!
      bytes += x.transferSize
      ms += Math.max(0, x.responseEnd - Math.max(end, x.responseStart))
      end = Math.max(end, x.responseEnd)
      // Twice, apart: what waited behind one lost packet comes at once on any line.
      if (bytes >= 20_000 && quick(4 * NARROW)) { if (from > burst) return false; burst = Math.min(burst, end) }
    }
    if (bytes < 100_000) continue
    if (quick(NARROW)) return false
    if (ms > 0.7 * (end - from)) is = true
  }
  return is
}
/** SRV-99: what is put by for later is 4.6 MB, and on a phone's slow line, or for somebody who saves data, it was more than half of a minute of Home. There it waits until the
 *  line is a better one, this visit (where the browser tells: Chrome) or another; an app on the home screen is there to open without a line, and has it at once. */
function wide(fn: () => void): void {
  const c = (navigator as { connection?: Line }).connection
  // One that has it already has nothing more to get.
  if (matchMedia('(display-mode: standalone)').matches || navigator.serviceWorker?.controller) return fn()
  performance.setResourceTimingBufferSize?.(3000)   // it keeps 250, two pages of them
  let done = false, looks = 0, next = 0
  const go = () => { if (!done) { done = true; c?.removeEventListener('change', on); fn() } }
  const says = () => !!c?.saveData || /2g|3g/.test(c?.effectiveType ?? '')
  // Another line, which nothing has come over yet: there it is the browser's word.
  const on = () => { if (says()) return; if ((c!.downlink ?? 9) >= NARROW) { keep(false); calm(go) } else look() }
  // Too little to tell by: somebody was here before and has most of it, or it is only on its way. Then it is what it was the last time, until there is enough; of a line nobody knows for so many seconds the best is thought. And a slow one is looked at again: it may have been the server that was slow, or be another by now.
  const look = () => {
    if (done) return
    clearTimeout(next)
    const is = slowLine(), slow = is ?? kept()
    if (is !== undefined) keep(slow)
    if (says()) return   // `on` hears when that changes
    if (slow || (is === undefined && looks < 3)) next = window.setTimeout(look, looks++ < 3 ? 4000 : 30_000)
    else if (looks) calm(go)
    else go()
  }
  c?.addEventListener('change', on)
  look()
}
/** What was found the last time, and when: for a day, so that who was at a track then and is at home now is not held to it. */
const SLOW = 'pacer.line.slow', DAY_MS = 864e5
const kept = (): boolean => { try { return Date.now() - Number(localStorage.getItem(SLOW) ?? 0) < DAY_MS } catch { return false } }
const keep = (slow: boolean): void => { try { if (slow) localStorage.setItem(SLOW, String(Date.now())); else localStorage.removeItem(SLOW) } catch { /* no storage: this visit alone */ } }

export function later(theApp: () => Promise<typeof import('./app/boot')>): void {
  const idle = (f: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 3000 }) : setTimeout(f, 200))
  idle(() => calm(() => {
    if ('storage' in navigator && localStorage.getItem('pacer.films.lone')) void import('./store/ownFilm').then((m) => m.sweepFilms()).catch(() => {})   // SRV-100: of recordings that were removed
    // Where a recording is opened its reader comes on any line: the wait would be after the drop.
    const reads = () => { if (!/social|home/.test(document.body.className)) void theApp().then((m) => m.prefetchScan()).catch(() => {}) }
    reads()
    addEventListener('hashchange', () => setTimeout(reads))
    wide(() => {
      // The video and export panels load as their own chunks (boot.prefetchPanels). The boot chunk warms the scan
      // worker and core.wasm; it is loaded already when a drop beat the idle callback.
      void theApp()
        .then((m) => {
          m.prefetchScan()
          m.prefetchPanels()
          if (marked('drop')) return   // a recording is open: nobody waits for the sample
          // The demo's telemetry: 165 KB.
          const l = document.createElement('link')
          l.rel = 'prefetch'
          l.href = demoUrl
          document.head.append(l)
        })
        .catch(() => {})
      // The service worker (WEB-21), so that precaching never competes with the drop screen, nor with a film.
      void import('./store/ownApp').then((m) => m.keepApp()).catch(() => {})
    })
  }))
}
