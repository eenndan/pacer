// The corners of a recording over the laps one wants to count (SRV-103): "All laps" is the desktop's table (statsTables.ts cornerRows), of every clean lap, and one that was spoiled by another kart is as
// clean as the rest: C5 spread by 0.99 s with it and by 0.07 without. By the same rules, from the times that the page has; with nothing left out they are that table's own figures to the digit (without_check.ts).
// Also the slowest time, which that table has none of. The best lap, Coaching and Stats are not touched by what is left out here.
import type { Session } from '../contracts'
import { pyFixed } from './ideal'
import { median, sigma } from './np'

const DASH = '—', fixed = (v: number | null): string => (v === null ? DASH : pyFixed(v, 2)), MIN_SPREAD_LAPS = 3
export interface Kept { n: number; slowest: string; /** Best, median, σ, what the median loses to the best, the quickest and the usual slowest point. */ cells: string[] }

/** `kmh`: the page's unit for a speed in m/s. */
export function without(s: Session, out: readonly number[], kmh = 3.6): Kept[] {
  const rows = (s.stats?.byLap?.rows ?? []).filter((r) => !out.includes(r.n))
  return (s.corners?.list ?? []).map((c, k) => {
    const its = rows.flatMap((r) => { const at = r.muted[k] ? undefined : s.laps.find((l) => l.n === r.n)?.corners?.[k]; return at && Number.isFinite(at.timeS) ? [at] : [] })
    const t = its.map((x) => x.timeS), v = its.map((x) => x.minSpeed * kmh), best = t.length ? Math.min(...t) : null, med = t.length ? median(t) : null
    const loss = t.length < 2 ? null : Number(pyFixed(Number(fixed(med)) - Number(fixed(best)), 2)), speed = (x: number): string => (v.length ? pyFixed(x, 1) : DASH)
    return { n: c.n, slowest: fixed(t.length ? Math.max(...t) : null), cells: [fixed(best), fixed(med), fixed(t.length >= MIN_SPREAD_LAPS ? sigma(t) : null), loss === null ? DASH : `${loss > 0 ? '+' : ''}${pyFixed(loss, 2)}`, speed(Math.max(...v)), speed(v.length ? median(v) : 0)] }
  })
}
