// What a picture or a clip says of a lap (WEB-128), taken field by field from a shared lap or from a lap of the open recording:
// never a place on the globe, a file's name, a date or an id.

import type { Lap, Session } from '../contracts'
import { store } from '../app/store'
import { api } from '../social/api'
import type { LapPost, LapTrace, SessionLaps, User } from '../social/contracts'
import { sectorsOf } from '../social/maths'
import { trackOf } from '../social/mine'
import { traceOfLap } from '../social/fromSession'
import { lapsOfSession } from '../social/sessionLaps'

export interface Side { name: string | null; lapTimeS: number; trace: LapTrace }
export interface Facts {
  kind: 'lap' | 'session' | 'pair' | 'strip'
  track: string | null
  /** Its class and the conditions, for a line of its own. */
  tags: string[]
  a: Side
  b?: Side
  /** The class, and seconds slower than its record at the track; 0: it is the record. */
  record?: { of: string; byS: number }
  /** Of the demo: its tag says so, and cannot be left out (WEB-181). */
  demo?: true
  sectorsS?: number[]
  session?: SessionLaps
  /** Every lap a bar (WEB-218; the desktop's share_lapstrip.py): it paints itself, at 1080 × 1350. */
  strip?: (c: CanvasRenderingContext2D) => void
}

/** Where the class would stand: a lap nobody drove has none (WEB-181). */
const DEMO = 'Synthetic demo'
/** A profile nobody has named yet is not a name. */
const nameOf = (u: User | null): string | null => (!u || u.handle === 'you' ? null : u.name)
const sideOf = (p: LapPost): Side => ({ name: nameOf(p.author), lapTimeS: p.lapTimeS, trace: p.trace })

export const lapFacts = (p: LapPost): Facts => ({
  kind: 'lap', track: p.track.name, tags: p.demo ? [DEMO] : [p.vehicleClass, p.conditions], a: sideOf(p), sectorsS: p.sectorsS, ...(p.demo ? { demo: true as const } : {}),
  ...(p.toRecordS === undefined ? {} : { record: { of: p.vehicleClass, byS: p.toRecordS } }),
})
export const sessionFacts = (p: LapPost): Facts => ({ ...lapFacts(p), kind: 'session', session: p.session! })
/** Two laps of one track; the line drawn is the quicker one's. */
export const pairFacts = (a: LapPost, b: LapPost): Facts => ({
  kind: 'pair', track: a.track.name, a: sideOf(a), b: sideOf(b), ...(a.demo || b.demo ? { demo: true as const } : {}),
  tags: a.demo || b.demo ? [DEMO] : a.vehicleClass === b.vehicleClass ? [a.vehicleClass] : [`${a.vehicleClass} and ${b.vehicleClass}`],
})
/** What the page of a shared lap offers: the lap; the day it is of; it and the lap it is compared with. */
export const factsOf = (p: LapPost, vs?: LapPost): Facts[] => [lapFacts(p), ...(p.session ? [sessionFacts(p)] : []), ...(vs ? [pairFacts(p, vs)] : [])]

export async function openFacts(s: Session, lap: Lap): Promise<Facts> {
  const trace = traceOfLap(s, lap)
  if (!trace) throw new Error('This lap has no line to draw.')
  const at = await trackOf(s)
  const [me, shared] = await Promise.all([api.me().catch(() => null), at ? api.track(at).catch(() => null) : null])
  return { kind: 'lap', ...(store.get().demo ? { demo: true as const } : {}), track: shared?.track.name ?? s.track.name, tags: store.get().demo ? [DEMO] : s.track.provisional ? ['Provisional timing'] : [], a: { name: nameOf(me), lapTimeS: Math.round(lap.timeS * 1000) / 1000, trace }, sectorsS: sectorsOf(trace) }
}
/** The session's laps as bars, where the desktop offers it: a confirmed line and two clean laps. */
async function stripOf(s: Session, f: Facts): Promise<Facts[]> {
  const demo = !!store.get().demo
  const [{ reportInput }, r, { pbMark }] = await Promise.all([import('../analysis/report'), import('../analysis/reportFigures'), import('../store/pbMark')])
  const i = reportInput(s, demo), card = i && r.cardData(s, i, demo ? '' : await pbMark(s)), d = card && r.stripData(s, demo ? { ...card, date: '' } : card)   // the demo was driven on no day
  return d && r.stripOffered(d) ? [{ ...f, kind: 'strip', tags: [], track: null, strip: (c) => r.paintOps(c, r.stripOps(d, r.canvasMetrics(c))) }] : []
}
/** A lap of the open recording; its session when the lap is the best of it; and all its laps in a strip. */
export async function openFactsOf(s: Session, lap: Lap): Promise<Facts[]> {
  const f = await openFacts(s, lap), session = lap.n === s.summary.fastestN ? lapsOfSession(s, lap) : null
  const strip = await stripOf(s, f).catch((e): Facts[] => { console.warn('[picture] no strip:', e); return [] })
  return [f, ...(session ? [{ ...f, kind: 'session' as const, session }] : []), ...strip]
}
