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

/** The service worker (WEB-21), so that precaching never competes with the drop screen, nor with a film, nor with a recording that is being opened (SRV-96).
 *  Production only (the dev server's modules aren't the precached files), and only where a service worker may run: https, or a loopback host. */
const register = (): void => {
  if (import.meta.env.PROD && 'serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname))) navigator.serviceWorker.register('./sw.js').catch(() => {})
}

export function later(theApp: () => Promise<typeof import('./app/boot')>): void {
  const idle = (f: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 3000 }) : setTimeout(f, 200))
  idle(() => calm(() => {
    // The video and export panels load as their own chunks (boot.prefetchPanels). The boot chunk warms the scan
    // worker and core.wasm; it is loaded already when a drop beat the idle callback.
    void theApp()
      .then(async (m) => {
        // SRV-96: what a recording needs first, and once that is here the rest.
        await m.prefetchFirst()
        if (marked('drop')) return   // a recording is open: it asks for the rest itself, and nobody waits for the sample
        m.prefetchPanels()
        // The demo's telemetry: 165 KB, and off the line at once when somebody opens a recording of their own (SRV-96).
        const stop = new AbortController()
        new PerformanceObserver((l, o) => { if (l.getEntriesByName('pacer:drop').length) { o.disconnect(); if (!marked('demo')) stop.abort() } }).observe({ type: 'mark' })
        void fetch(demoUrl, { priority: 'low', signal: stop.signal }).then((r) => r.arrayBuffer()).catch(() => {})
      })
      .catch(() => {})
      .then(async () => { for (let i = 0; i < 200 && marked('drop') && !marked('settled'); i++) await new Promise((ok) => setTimeout(ok, 300)) })
      .then(register)
    if ('storage' in navigator && localStorage.getItem('pacer.films.lone')) void import('./store/ownFilm').then((m) => m.sweepFilms()).catch(() => {})   // SRV-100: of recordings that were removed
  }))
}
