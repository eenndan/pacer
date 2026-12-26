// What the page fetches for later, once it has what it is there for (main.ts asks for this file after the first paint).
import demoUrl from './demo/demo.bin?url'

/** SRV-92: `fn` once nothing of the page is still coming and no film of it still loads (twice, a second apart), or 40 s have gone. On a line of 1.6 Mbit/s the
 *  app's 660 other files, asked for as soon as something was drawn, took the line from the page and its film. The analysis waits for none of this. */
function calm(fn: () => void): void {
  const end = performance.now() + 40_000
  let still = 0
  const look = () => {
    // `data-coming`: a film whose address is not here yet (kit/Media.tsx).
    const busy = !document.querySelector('main.soc') || document.querySelector('main.soc :is([aria-busy=true], [data-coming])') || [...document.querySelectorAll('video')].some((v) => v.networkState === 2 && v.currentSrc.startsWith('http'))
    still = busy ? 0 : still + 1
    if (!/social|home/.test(document.body.className) || still > 1 || performance.now() > end) fn()
    else setTimeout(look, 1000)
  }
  look()
}

export function later(theApp: () => Promise<typeof import('./app/boot')>): void {
  const idle = (f: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 3000 }) : setTimeout(f, 200))
  idle(() => calm(() => {
    // The video and export panels load as their own chunks (boot.prefetchPanels). The boot chunk warms the scan
    // worker and core.wasm; it is loaded already when a drop beat the idle callback.
    void theApp()
      .then((m) => {
        m.prefetchScan()
        m.prefetchPanels()
        // The demo's telemetry is small (~50 KB gz).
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
  }))
}
