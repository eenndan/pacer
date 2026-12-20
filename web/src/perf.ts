// The speed marks of WEB-PLAN §3.8. Each mark is a performance.mark plus a measure from
// `drop`; window.__pacerPerf() returns ms since drop for each one seen (Playwright reads it),
// and `?perf` in the URL shows them in a small fixed box.

// `play` is the click (or Space) that asked for a lap to play: first-frame − play is the step-5
// figure. `export-start` is the export's click, so export-done − export-start is its wall time.
// `reopen` is a click on a Recent entry (WEB-20): like `drop` it starts a run, and every later
// mark counts from it, so first-lap after a reopen is the step-7 figure. `g-late` (WEB-44) is the
// late g-meter message applied to the shown Session and painted (boot.ts).
export type PerfMark = 'drop' | 'reopen' | 'ack' | 'first-lap' | 'scan-done' | 'g-late' | 'play' | 'first-frame' | 'export-start' | 'export-done'

const NAMES: readonly PerfMark[] = ['drop', 'reopen', 'ack', 'first-lap', 'scan-done', 'g-late', 'play', 'first-frame', 'export-start', 'export-done']
let start: 'drop' | 'reopen' = 'drop'
const PREFIX = 'pacer:'
const seen: Partial<Record<PerfMark, number>> = {}
let box: HTMLElement | null = null

declare global {
  interface Window {
    __pacerPerf: () => Partial<Record<PerfMark, number>>
  }
}

export function mark(name: PerfMark): void {
  const m = performance.mark(PREFIX + name)
  if (name === 'drop' || name === 'reopen') {
    // A new drop (or reopen) starts a new run: forget the previous one's marks.
    for (const k of NAMES) delete seen[k]
    seen[name] = 0
    start = name
  } else {
    const from = performance.getEntriesByName(PREFIX + start, 'mark').at(-1)
    if (from) {
      performance.measure(PREFIX + name, PREFIX + start, PREFIX + name)
      seen[name] = m.startTime - from.startTime
    }
  }
  render()
}

window.__pacerPerf = () => ({ ...seen })

const enabled = new URLSearchParams(location.search).has('perf')

function render(): void {
  if (!enabled) return
  if (!box) {
    box = document.createElement('pre')
    box.style.cssText =
      'position:fixed;right:8px;bottom:8px;z-index:9999;margin:0;padding:6px 8px;' +
      'font:11px/1.4 ui-monospace,monospace;background:#000c;color:#9f9;border-radius:4px;' +
      'pointer-events:none'
    document.body.append(box)
  }
  box.textContent = NAMES.map((n) => {
    const v = seen[n]
    return `${n.padEnd(12)}${v === undefined ? '—' : v.toFixed(0) + ' ms'}`
  }).join('\n')
}

if (enabled) {
  if (document.body) render()
  else addEventListener('DOMContentLoaded', render, { once: true })
}

/** The drop screen is interactive (WEB-21): the entry module evaluated and the drop handler
 *  attached. A plain mark from navigation start, apart from the drop-relative ones above;
 *  scripts/startup.mjs reads it. */
export const markInteractive = (): void => void performance.mark('pacer:interactive')
