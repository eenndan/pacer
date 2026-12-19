// The speed marks of WEB-PLAN §3.8. Each mark is a performance.mark plus a measure from
// `drop`; window.__pacerPerf() returns ms since drop for each one seen (Playwright reads it),
// and `?perf` in the URL shows them in a small fixed box.

// `play` is the click (or Space) that asked for a lap to play: first-frame − play is the step-5
// figure. `export-start` is the export's click, so export-done − export-start is its wall time.
export type PerfMark = 'drop' | 'ack' | 'first-lap' | 'scan-done' | 'play' | 'first-frame' | 'export-start' | 'export-done'

const NAMES: readonly PerfMark[] = ['drop', 'ack', 'first-lap', 'scan-done', 'play', 'first-frame', 'export-start', 'export-done']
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
  if (name === 'drop') {
    // A new drop starts a new run: forget the previous one's marks.
    for (const k of NAMES) delete seen[k]
    seen.drop = 0
  } else {
    const drop = performance.getEntriesByName(PREFIX + 'drop', 'mark').at(-1)
    if (drop) {
      performance.measure(PREFIX + name, PREFIX + 'drop', PREFIX + name)
      seen[name] = m.startTime - drop.startTime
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
