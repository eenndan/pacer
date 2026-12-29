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
/** What the line carries, Mbit/s, by what this page got over it: the quickest 100 KB in a row, for a film beside them takes its part. Undefined: too few to tell by. Not by the browser's
 *  own figure: a Chrome that has measured nothing yet says 1.3 to 1.6 on any line. */
function carried(): number | undefined {
  const all = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((x) => x.transferSize > 0 && !/video|audio/.test(x.initiatorType)).sort((x, y) => x.responseStart - y.responseStart)
  let best: number | undefined
  all.forEach((first, i) => {
    let bytes = 0, end = 0
    for (let k = i; k < all.length && bytes < 100_000; k++) { bytes += all[k]!.transferSize; end = Math.max(end, all[k]!.responseEnd) }
    if (bytes >= 100_000) best = Math.max(best ?? 0, (bytes * 8) / Math.max(1, end - first.responseStart) / 1000)
  })
  return best
}
/** SRV-99: what is put by for later is 4.6 MB, and on a phone's slow line, or for somebody who saves data, it was more than half of a minute of Home. There it waits until the
 *  line is a better one, this visit (where the browser tells: Chrome) or another; an app on the home screen is there to open without a line, and has it at once. */
function wide(fn: () => void): void {
  const c = (navigator as { connection?: Line }).connection
  if (matchMedia('(display-mode: standalone)').matches) return fn()
  let done = false
  const go = () => { if (!done) { done = true; c?.removeEventListener('change', on); fn() } }
  const says = () => !!c?.saveData || /2g|3g/.test(c?.effectiveType ?? '')
  // Another line, which nothing has come over yet: there it is the browser's word.
  const on = () => { if (!says() && (c!.downlink ?? 9) >= NARROW) { keep(false); calm(go) } }
  // Somebody who was here before has most of it, and too little comes to tell by: then it is what it was the last time, until there is enough.
  const look = () => {
    const is = carried()
    if (is !== undefined) keep(is < NARROW)
    if (!says() && !kept()) return go()
    if (is === undefined && !done) setTimeout(look, 30_000)
  }
  c?.addEventListener('change', on)
  look()
}
const SLOW = 'pacer.line.slow'
const kept = (): boolean => { try { return !!localStorage.getItem(SLOW) } catch { return false } }
const keep = (slow: boolean): void => { try { if (slow) localStorage.setItem(SLOW, '1'); else localStorage.removeItem(SLOW) } catch { /* no storage: this visit alone */ } }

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
      // Production only (the dev server's modules aren't the precached files), and only where a
      // service worker may run: https, or a loopback host.
      if (import.meta.env.PROD && 'serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname))) navigator.serviceWorker.register('./sw.js').catch(() => {})
    })
  }))
}
