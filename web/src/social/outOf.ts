// Why a lap of one's own is not in a challenge (SRV-98): what `counts` in server/src/domains/groups.ts asks of a lap, in words for its driver, and for nobody else: it may be one that only they see.
import type { Challenge, Visibility } from './contracts'

/** 'track': another layout, which is a track of its own. */
export type Why = 'track' | 'class' | 'conditions' | 'seen' | 'early' | 'late'
export interface Missed { id: string; lapTimeS: number; why: Why[]; track: string; vehicleClass: string; conditions: string; visibility: Visibility }
export interface Own extends Omit<Missed, 'why'> { trackId: string; createdAt: number; /** When all could see it first. */ openAt?: number | null }

const plain = (s: string): string => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** "Cinder Loop long" beside "Cinder Loop": where tracks lie nobody is told, and by their names two layouts of one place say so. */
export const layoutOf = (a: string, b: string): boolean => { const [p, q] = [plain(a), plain(b)]; return p !== q && p.length > 3 && q.length > 3 && (`${p} `.startsWith(`${q} `) || `${q} `.startsWith(`${p} `)) }

type Of = { track: Pick<Challenge['track'], 'id' | 'name'> } & Pick<Challenge, 'vehicleClass' | 'conditions' | 'startsAt' | 'endsAt'>
/** Empty: nothing that is known here speaks against it, or it is of another place altogether. */
export function whyNot(c: Of, l: Own): Why[] {
  const there = l.trackId === c.track.id
  if (!there && !layoutOf(l.track, c.track.name)) return []
  const why: Why[] = []
  if (!there) why.push('track')
  if (l.vehicleClass !== c.vehicleClass) why.push('class')
  if (c.conditions && l.conditions !== c.conditions) why.push('conditions')
  if (l.visibility !== 'public') why.push('seen')
  if (l.createdAt < c.startsAt) why.push('early')
  else if (l.createdAt >= c.endsAt || (l.visibility === 'public' && (l.openAt ?? l.createdAt) >= c.endsAt)) why.push('late')
  return why
}
/** The quickest of each kind, three at most, of those quicker than the one that counts. */
export function missed(c: Of, own: readonly Own[], best?: number): Missed[] {
  const had = new Set<string>()
  return own.filter((l) => best === undefined || l.lapTimeS < best).sort((a, b) => a.lapTimeS - b.lapTimeS).flatMap((l): Missed[] => {
    const why = whyNot(c, l), k = why.join()
    if (!why.length || had.has(k)) return []
    had.add(k)
    const { trackId: _, createdAt: __, openAt: ___, ...is } = l
    return [{ ...is, why }]
  }).slice(0, 3)
}
const WORDS: Record<Why, (m: Missed) => string> = {
  track: (m) => `it is of ${m.track}, which is a track of its own`,
  class: (m) => `it is in the class ${m.vehicleClass}`,
  conditions: (m) => `it was ${m.conditions.toLowerCase()}`,
  seen: (m) => (m.visibility === 'private' ? 'only you see it' : 'only your followers see it'),
  early: () => 'it was posted before this began',
  late: () => 'it was not there for all to see before the end',
}
/** "only your followers see it. Open it to everybody before the end, and it counts." */
export const whyText = (m: Missed, running: boolean): string => `${m.why.map((w) => WORDS[w](m)).join(', and ')}.${running && m.why.join() === 'seen' ? ' Let everybody see it before the end, and it counts.' : ''}`
