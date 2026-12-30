// WEB-223: which columns the lap table shows beside the lap, its time and its gap: the sectors where there are lines, and on request the
// lap's length and its speed over the line (the desktop's Dist and Entry). Kept in this browser.
import { useEffect, useState } from 'preact/hooks'

export interface LapCols { sectors: boolean; dist: boolean; entry: boolean }
const KEY = 'pacer.laps.cols'
let now: LapCols = { sectors: true, dist: false, entry: false }
const look = (): void => { try {
  const kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<LapCols>
  for (const k of Object.keys(now) as (keyof LapCols)[]) if (typeof kept[k] === 'boolean') now = { ...now, [k]: kept[k] }
} catch { /* the page's own */ } }
look()
const subs = new Set<() => void>()

export const lapCols = (): LapCols => now
export function setLapCols(patch: Partial<LapCols>): void {
  look()   // another tab may have set another of them since
  now = { ...now, ...patch }
  try { localStorage.setItem(KEY, JSON.stringify(now)) } catch { /* until this page closes */ }
  for (const f of [...subs]) f()
}
export function useLapCols(): LapCols {
  const [v, set] = useState(now)
  useEffect(() => {
    const f = (): void => set(now)
    f()
    subs.add(f)
    return () => void subs.delete(f)
  }, [])
  return v
}
