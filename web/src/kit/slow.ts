// Whether this machine is a slow one (SRV-99): it has stood still for this long at one thing, once since it opened the page. What is only for its sake (a page in two pieces, the first
// picture drawn beside the page) is done nowhere else, so on a quick one nothing looks different. A browser that does not say (Safari, Firefox) is taken for a quick one.
const STOOD_MS = 100
let stood = false
try {
  const o = new PerformanceObserver((l) => { if (l.getEntries().some((e) => e.duration > STOOD_MS)) { stood = true; o.disconnect() } })
  o.observe({ type: 'longtask', buffered: true })
} catch { /* it does not say */ }
export const isSlow = (): boolean => stood
