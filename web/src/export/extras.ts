// WEB-208: what an exported lap's overlay is given besides its frames: the corner cards (studio/overlay/corner_cards.py), the ghost of the
// best lap (overlay/ghost.py) and the line that says where and when (overlay/track_date.py). Read off the page's own session, never
// worked out again: a card says what the corners table says, the ring is the lap race's.
import type { Lap, Session } from '../contracts'
import { U } from '../app/format'
import { pyFixed } from '../analysis/ideal'
import { lapCorners, type CornerRef } from '../analysis/lapCorners'
import { mediaAt } from '../analysis/pass'
import { fieldOf, type Field } from '../analysis/race'
import { sessionDate } from '../analysis/report'
import { stretchOf } from '../analysis/typical'
import type { Card, Extras } from './looks'

/** The cards of a lap, or of its pass through corner `key` alone; in the order they come up. */
export function cardsOf(s: Session, lap: Lap, ref?: CornerRef | null, key?: number): Card[] {
  const v = lapCorners(s, lap.n, ref), word = ref?.corners?.length === s.corners?.list.length && ref ? 'ref' : 'best'
  if (!v || (key ?? 1) < 0) return []
  return v.rows.flatMap((r, i): Card[] => {
    const e = stretchOf(s, lap.n, r.n), [, time, delta] = r.cells
    if (!e || time!.muted || (key !== undefined && key !== r.n)) return []   // not matched on track: no card
    const level = !v.self && Math.abs(Number(delta!.text.replace('−', '-'))) < 0.07
    return [{ at: mediaAt(s, e[1]), label: `C${r.n}`, speed: pyFixed(lap.corners![i]!.minSpeed * U.kmh, 1), tone: delta!.tone ?? 0,
      delta: v.self ? null : level ? `≈ ${word}` : `${delta!.text} s vs ${word}` }]
  }).sort((a, b) => a.at - b.at)
}

const fields = new WeakMap<Session, Field | null>()
const field = (s: Session): Field | null => {
  if (!fields.has(s)) fields.set(s, fieldOf(s))
  return fields.get(s)!
}
/** Why there is no ghost of the best lap on this lap's film; '' where there is one. */
export function noGhost(s: Session, lap: Lap | null, ref: boolean): string {
  if (ref) return 'The Δ is against the reference lap'
  if (s.track.provisional) return 'The start line is not confirmed'
  if (!lap) return ''
  if (lap.n === s.summary.fastestN) return 'This is your best lap'
  const f = field(s)
  return f && f.best.n === s.summary.fastestN && f.laps.some((l) => l.n === lap.n) && f.laps.some((l) => l.n === f.best.n) ? '' : 'This lap could not be matched to your best lap'
}
export function ghostOf(s: Session, lap: Lap, ref: boolean): Extras['ghost'] {
  if (noGhost(s, lap, ref)) return null
  const { t, x, y } = field(s)!.best
  return { t, x, y }
}

/** "Track · 2026-09-12"; the demo was never driven on a day. Nothing is made up: '' where neither is known. */
export const titleOf = (s: Session, demo: boolean): string => [s.track.name?.trim() ?? '', demo ? '' : sessionDate(s.stats?.report?.wall ?? null)].filter(Boolean).join(' · ')
