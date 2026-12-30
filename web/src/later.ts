// What the page fetches for later, once it has what it is there for (main.ts asks for this file after the first paint).
import demoUrl from './demo/demo.bin?url'
import oneFile from './worker/scan.worker?worker&url'

/** SRV-92: `fn` once nothing of the page is still coming and no film of it still loads (twice, a second apart), or 40 s have gone. On a line of 1.6 Mbit/s the
 *  app's 660 other files, asked for as soon as something was drawn, took the line from the page and its film. The analysis waits for none of this. */
const marked = (name: string): boolean => performance.getEntriesByName(`pacer:${name}`).length > 0
function calm(fn: () => void): void {
  const end = performance.now() + 40_000
  let still = 0
  const look = () => {
    // `k-skel`: a part of a page that is there; the file by which the line is measured came before the laps of a club (SRV-101).
    // `data-coming`: a film whose address is not here yet (kit/Media.tsx).
    // SRV-100: a recording being opened needs its worker and its first page from the same line (app/boot.ts `settled`).
    const opens = marked('drop') && !marked('settled')
    const busy = opens || !document.querySelector('main.soc') || document.querySelector('main.soc :is([aria-busy=true], [data-coming], .k-skel)') || [...document.querySelectorAll('video')].some((v) => v.networkState === 2 && v.currentSrc.startsWith('http'))
    still = busy ? 0 : still + 1
    if ((!opens && !/social|home/.test(document.body.className)) || still > 1 || performance.now() > end) fn()
    else setTimeout(look, 1000)
  }
  look()
}

interface Line extends EventTarget { saveData?: boolean; effectiveType?: string; downlink?: number }
/** Mbit/s: of less the pages and their films need all. */
const NARROW = 2
/** What the line carries, Mbit/s, by one file of what is put by anyway (84 KB), fetched once the page is quiet. Not by what the page itself got: a hundred small files, a server and a processor at work on each,
 *  measure the machine, and an old phone on a good line was taken for one on a slow line. Nor by the browser's figure: a Chrome that has measured nothing yet says 1.3 to 1.6 on any. */
async function carries(): Promise<number> {
  performance.setResourceTimingBufferSize?.(3000)   // full after 250, two pages of them, it notes no more
  const url = new URL(oneFile, document.baseURI).href
  await (await fetch(url, { cache: 'reload', priority: 'low' })).arrayBuffer()
  const e = performance.getEntriesByName(url).at(-1) as PerformanceResourceTiming | undefined
  return e?.transferSize ? (e.transferSize * 8) / Math.max(1, e.responseEnd - e.responseStart) / 1000 : Infinity   // it does not say: as before there was a rule
}
/** SRV-99: what is put by for later is 4.6 MB, and on a phone's slow line, or for somebody who saves data, it was more than half of a minute of Home. There it waits until the
 *  line is a better one, this visit (where the browser tells: Chrome) or another; an app on the home screen is there to open without a line, and has it at once. */
function wide(fn: () => void): void {
  const c = (navigator as { connection?: Line }).connection
  // One that has it already has nothing more to get.
  if (matchMedia('(display-mode: standalone)').matches || navigator.serviceWorker?.controller) return fn()
  const says = () => !!c?.saveData || /2g|3g/.test(c?.effectiveType ?? '')
  let busy = false, done = false, last = -Infinity
  const look = async (tries: number): Promise<void> => {
    if (busy || done || says()) return   // `on` hears when that changes
    busy = true
    last = performance.now()
    const mbit = await carries().catch(() => null)   // null: no line at all, which says nothing of it
    busy = false
    if (says()) return
    if (mbit !== null && mbit >= NARROW) { done = true; keep(false); c?.removeEventListener('change', on); return fn() }
    if (mbit !== null) keep(true)
    // Once more: it may have been the machine that had no time.
    if (tries > 1) setTimeout(() => calm(() => void look(tries - 1)), 20_000)
  }
  // Another line, or another figure for the same: that is tried every ten minutes at the most.
  const on = () => { if (!says() && ((c!.downlink ?? 0) >= NARROW || performance.now() - last > 6e5)) calm(() => void look(1)) }
  c?.addEventListener('change', on)
  if (!kept()) void look(2)
}
/** That it was a slow one, and when: for four hours, so that who was at a track at noon is not held to it at home in the evening. */
const SLOW = 'pacer.line.slow', HOURS_MS = 4 * 36e5
const kept = (): boolean => { try { return Date.now() - Number(localStorage.getItem(SLOW) ?? 0) < HOURS_MS } catch { return false } }
const keep = (slow: boolean): void => { try { if (slow) localStorage.setItem(SLOW, String(Date.now())); else localStorage.removeItem(SLOW) } catch { /* no storage: this visit alone */ } }

export function later(theApp: () => Promise<typeof import('./app/boot')>): void {
  const idle = (f: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 3000 }) : setTimeout(f, 200))
  idle(() => calm(() => {
    performance.mark('pacer:later')   // from here on nothing of it is the page's (scripts/online/halfway.mjs)
    if ('storage' in navigator && localStorage.getItem('pacer.films.lone')) void import('./store/ownFilm').then((m) => m.sweepFilms()).catch(() => {})   // SRV-100: of recordings that were removed
    // Where a recording is opened, what it needs up to its first page comes on any line: the wait would be after the drop.
    const reads = async (): Promise<unknown> => (/social|home/.test(document.body.className) ? undefined : theApp().then((m) => m.prefetchFirst()).catch(() => {}))
    addEventListener('hashchange', () => setTimeout(reads))
    // Then the rest, and first of all how good the line is: before that, it fetched the reader twice while somebody chose a file (SRV-96). Nor while a recording is being opened.
    const opened = async (): Promise<void> => { for (let i = 0; i < 200 && marked('drop') && !marked('settled'); i++) await new Promise((ok) => setTimeout(ok, 300)) }
    void reads().then(opened).then(() => wide(() => {
      // The video and export panels load as their own chunks (boot.prefetchPanels). The boot chunk warms the scan
      // worker and core.wasm; it is loaded already when a drop beat the idle callback.
      void theApp()
        .then(async (m) => {
          await m.prefetchFirst()
          m.prefetchPanels()
          if (marked('drop')) return   // a recording is open: nobody waits for the sample
          // The demo's telemetry: 165 KB, and off the line at once when somebody opens a recording of their own (SRV-96).
          const stop = new AbortController()
          new PerformanceObserver((l, o) => { if (l.getEntriesByName('pacer:drop').length) { o.disconnect(); if (!marked('demo')) stop.abort() } }).observe({ type: 'mark' })
          void fetch(demoUrl, { priority: 'low', signal: stop.signal }).then((r) => r.arrayBuffer()).catch(() => {})
        })
        .catch(() => {})
        .then(opened)
        // The service worker (WEB-21), so that precaching never competes with the drop screen, nor with a film, nor with a recording that is being opened.
        .then(() => import('./store/ownApp')).then((m) => m.keepApp()).catch(() => {})
    }))
  }))
}
