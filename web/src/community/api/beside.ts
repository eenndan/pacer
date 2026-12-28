// What stands between the reader and somebody besides their words (SRV-101), of this browser's own store and its sample; online the server says it (server/src/domains/talk/beside.ts).
import type { BesideRow, Page, ReviewRequest } from '../types'
import { whoReads } from '../reader'
import { duels } from './duels'
import { reviews } from './reviews'

const PAGES = 5
async function all(box: 'asked' | 'mine'): Promise<ReviewRequest[]> {
  const out: ReviewRequest[] = []
  for (let at: string | null = null, n = 0; n < PAGES; n++) { const p: Page<ReviewRequest> = await reviews(box, at); out.push(...p.items); if (!(at = p.next)) break }
  return out
}
/** With one driver, the oldest first; without a name, with everybody. */
export async function beside(handle?: string): Promise<BesideRow[]> {
  const me = (await whoReads()).id, [asked, mine, two] = await Promise.all([all('asked'), all('mine'), duels()])
  const of = (q: ReviewRequest): BesideRow[] => {
    const waits = (id: string) => q.state !== 'closed' && !q.reviews.some((v) => v.by.id === id), base = { of: q.id, ...(q.sample ? { sample: true as const } : {}) }
    return [
      ...(q.mine ? (q.to.users ?? []).map((who): BesideRow => ({ ...base, kind: 'ask', id: `${q.id}-${who.id}`, at: q.at, who, mine: true, text: q.ask, ...(waits(who.id) ? { waits: 'them' } : {}) }))
        : [{ ...base, kind: 'ask' as const, id: `${q.id}-${me}`, at: q.at, who: q.lap.author, mine: false, text: q.ask, ...(waits(me) ? { waits: 'me' as const } : {}) }]),
      ...q.reviews.flatMap((v): BesideRow[] => (!q.mine === (v.by.id === me) ? [{ ...base, kind: 'review', id: v.id, at: v.at, who: q.mine ? v.by : q.lap.author, mine: !q.mine, text: v.summary, notes: v.notes.map(({ atM, text }) => ({ atM, text })), lap: q.lap.id }] : [])),
    ]
  }
  return [...asked.filter((q) => !q.mine).flatMap(of), ...mine.flatMap(of), ...two.flatMap((d): BesideRow[] => {
    if (!d.me) return []
    const own = d.me === 'from'
    return [{ kind: 'duel', of: d.id, id: d.id, at: d.state === 'finished' || d.state === 'lapsed' ? d.endsAt : d.startsAt ?? d.askedAt, who: d[own ? 'to' : 'from'].user, mine: own, text: d.track.name, duel: d, ...(d.sample ? { sample: true } : {}), ...(d.state === 'asked' ? { waits: own ? 'them' : 'me' } : {}) }]
  })].filter((x) => !handle || x.who.handle === handle).sort((a, b) => a.at - b.at)
}
