import { hundredths } from '../app/format'
import type { Tale } from './work'
import { nth } from '../social/ui'
import { SPREAD, restOn, within } from '../compare/spread'
export type CardKind = 'time' | 'best' | 'laps' | 'gain' | 'grounds' | 'near' | 'next'
/** Which cards there is something to say on. */
export function cardsOf(t: Tale): CardKind[] {
  if (t.time) return t.recap.laps ? ['time', ...(t.best ? ['best' as const] : []), ...(t.time.grounds.length ? ['grounds' as const] : []), ...(t.near ? ['near' as const] : []), 'next'] : []
  const few = (t.session?.laps.filter((l) => !l.off).length ?? 0) < 3
  return ['best', ...(few ? [] : ['laps' as const, 'gain' as const]), ...(t.near ? ['near' as const] : []), 'next']
}
/** Of the nearest driver, where no corner tells: whom it is against, too, for a minute before the recording itself had named a corner (SRV-104.29). */
export const againstSays = (n: NonNullable<Tale['near']>): string => `The gap to ${n.user.name}: ${within(n.face ? restOn(n.face.answer, 0, 1) : SPREAD)}`
export const whose = (t: Tale): string => (t.mine ? 'Your' : `${t.who.name}'s`)
export function placeLine(t: Tale): string {
  const p = t.place
  if (!p) return t.best?.n ? `Lap ${t.best.n} of ${t.recap.laps}` : t.sub
  if (p.drivers < 2) return 'The first time here'
  return p.rank === 1 ? `Quickest of ${p.drivers} drivers` : `${nth(p.rank)} of ${p.drivers} drivers`
}
const THIRD = ['first', 'middle', 'last'] as const
export function gainLine(t: Tale): { head: string; line: string } {
  const g = t.gain, s = t.session
  if (!g || !s) { const at = s ? s.laps.findIndex((l) => l.n === s.bestN) + 1 : 1; return { head: `Quickest on lap ${at} of ${s?.laps.length ?? 1}`, line: at <= 2 ? 'On it from the start' : '' } }
  if (g.cut) return { head: `C${g.cut.corner} gave the most`, line: `${hundredths(g.cut.ms)} s quicker through it than on lap ${g.firstN}` }
  if (g.third) return { head: `The ${THIRD[g.third.n - 1]} third gave the most`, line: `${g.third.byS.toFixed(3)} s of the ${g.byS.toFixed(3)} s came there` }
  return { head: `${g.byS.toFixed(3)} s found`, line: `Since lap ${g.firstN}` }
}
/** With nobody ahead: only what the laps here say. A track nobody else shared is not one that was won. */
export const alone = (t: Tale): { head: string; line: string } => (t.place?.rank === 1 && t.place.drivers > 1 ? { head: 'Nobody quicker here', line: t.mine ? 'Yours to defend' : '' } : { head: 'Nobody to chase here yet', line: '' })
