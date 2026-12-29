// Whether this machine is a slow one (SRV-99): it has stood still for this long at one thing, twice since it opened the page (once a quick one may, with nothing in its caches yet). What is only for its sake (a page in two pieces, the first
// picture drawn beside the page) is done nowhere else, so on a quick one nothing looks different. A browser that does not say (Safari, Firefox) is taken for a quick one.
const STOOD_MS = 100
let stood = 0
try {
  const o = new PerformanceObserver((l) => { stood += l.getEntries().filter((e) => e.duration > STOOD_MS).length; if (stood > 1) o.disconnect() })
  o.observe({ type: 'longtask', buffered: true })
} catch { /* it does not say */ }
export const isSlow = (): boolean => stood > 1
