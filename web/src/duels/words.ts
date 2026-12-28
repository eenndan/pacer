// What a duel says of itself (WEB-221), one way for the page, the list, the feed and the picture.
import { isLevel } from '../compare/level'
import { lapTime } from '../app/format'
import type { Against } from '../community/api/duels'
import type { Duel, DuelFormat, DuelSide } from '../community/types'

const MIN = 6e4, HOUR = 60 * MIN, DAY = 24 * HOUR
/** "2 d 4 h", "3 h 12 min", "40 s": never more than two parts. */
export function span(ms: number): string {
  const m = Math.max(0, ms)
  if (m >= DAY) { const d = Math.floor(m / DAY), h = Math.floor((m % DAY) / HOUR); return h && d < 10 ? `${d} d ${h} h` : `${d} d` }
  if (m >= HOUR) { const h = Math.floor(m / HOUR), n = Math.floor((m % HOUR) / MIN); return n ? `${h} h ${n} min` : `${h} h` }
  return m >= MIN ? `${Math.floor(m / MIN)} min` : `${Math.ceil(m / 1000)} s`
}
export const ago = (at: number, now = Date.now()): string => (now - at < MIN ? 'now' : span(now - at).split(' ').slice(0, 2).join(' '))

export const FORMATS: Record<DuelFormat, { title: string; line: string; icon: 'trophy' | 'chart-line' | 'flag-checkered' }> = {
  best: { title: 'Best lap', line: 'The quicker best lap when time is up', icon: 'trophy' },
  improved: { title: 'Most improved', line: 'Who takes more off their own best', icon: 'chart-line' },
  corners: { title: 'Corners won', line: 'Best lap against best lap, corner by corner', icon: 'flag-checkered' },
}
export const nameIn = (d: Duel, w: 'from' | 'to'): string => (d.me === w ? 'You' : d[w].user.name)
/** Left and in orange is the other one where the reader is in it, as in Compare, in a post and in a message: with "You" on the left here, all five who went from a duel to its comparison took the wrong kart for theirs (SRV-104.21). */
export const leftOf = (d: Duel): 'from' | 'to' => (d.me === 'from' ? 'to' : 'from')
export const otherOf = (w: 'from' | 'to'): 'from' | 'to' => (w === 'from' ? 'to' : 'from')

/** Two drivers' duels so far: "2 : 1", "2 : 1, 1 drawn"; only drawn ones are no 0 : 0. */
export const against = (r: Pick<Against, 'won' | 'lost' | 'level'>): string => (r.won + r.lost ? `${r.won} : ${r.lost}${r.level ? `, ${r.level} drawn` : ''}` : r.level > 1 ? `${r.level} drawn` : 'Drawn')
/** Whose is said: "1 : 0, 1 drawn" beside both names was worked out. */
export const scored = (r: Pick<Against, 'won' | 'lost' | 'level'>): string => ([[r.won, 'won'], [r.lost, 'lost'], [r.level, 'drawn']] as const).filter(([n]) => n).map(([n, t]) => `${n}\u00a0${t}`).join(', ')

export interface Lead { /** Null: level. */ who: 'from' | 'to' | null; /** Seconds, or corners. */ by: number }
export function leadOf(d: Duel): Lead | null {
  const x = d.from.score, y = d.to.score
  if (x === null || y === null) return null
  const by = d.format === 'corners' ? Math.abs(x - y) : Math.abs(Math.round(x * 1000) - Math.round(y * 1000)) / 1000
  // Once it is over the result says it; until then, what GPS can tell (WEB-275).
  const even = by === 0 || (d.winner ? d.winner === 'level' : d.format !== 'corners' && isLevel(by, d.levelS ?? 0))
  return { who: even ? null : (d.format === 'best' ? x < y : x > y) ? 'from' : 'to', by }
}
export const amount = (d: Duel, by: number): string => (d.format === 'corners' ? `${by} ${by === 1 ? 'corner' : 'corners'}` : `${by.toFixed(3)} s`)
/** Too near for a lead: who is ahead by the clock all the same. That it is not sure goes with it: this line stands in lists, on a picture and in what is sent. */
const byClock = (d: Duel, by: number): string => { const w = (d.format === 'best' ? d.from.score! < d.to.score! : d.from.score! > d.to.score!) ? 'from' : 'to'; return `By the clock ${d.me === w ? 'you lead' : `${d[w].user.name} leads`} by ${amount(d, by)}, too close to be sure` }
/** "You lead by 0.214 s", "Apex Otter won by 2 corners". */
export function headline(d: Duel): string {
  const l = leadOf(d), me = d.me ? nameIn(d, d.me) : ''
  if (d.state === 'declined') return 'Declined'
  if (d.state === 'lapsed') return d.startsAt === undefined ? 'Never answered' : 'Nobody won: a lap was missing'
  if (d.state === 'asked') return d.me === 'to' ? `${d.from.user.name} challenges you` : d.me === 'from' ? `Waiting for ${d.to.user.name}` : `${d.from.user.name} asked ${d.to.user.name}`
  // Not "yet": it may have been there, and be deleted or no longer public. Which of these is its driver's business (SRV-64).
  if (!l) { const none = (['from', 'to'] as const).filter((w) => !d[w].lap); return none.length === 1 ? `${nameIn(d, none[0]!)} ${none[0] === d.me ? 'have' : 'has'} no lap in it` : 'No laps in it' }
  if (!l.who && l.by) return d.state === 'finished' ? `A draw: ${amount(d, l.by)} apart` : byClock(d, l.by)
  if (!l.who) return d.state === 'finished' ? 'A draw' : d.format === 'corners' ? 'As many corners each' : 'The same time'
  const n = nameIn(d, l.who), you = n === me && !!me
  return d.state === 'finished' ? `${n} won by ${amount(d, l.by)}` : `${n} ${you ? 'lead' : 'leads'} by ${amount(d, l.by)}`
}
/** A side's own figure, and what it is of. */
export const scoreText = (d: Duel, s: DuelSide): string => (d.format === 'corners' ? (s.score === null ? '–' : String(s.score)) : d.format === 'improved' ? (s.score === null ? '–' : s.score > 0 ? `−${s.score.toFixed(3)}` : '0.000') : lapTime(s.score ?? s.lap?.lapTimeS))
