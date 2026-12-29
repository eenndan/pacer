// What a coach said at this track, and what became of it (SRV-97.11): the corner each review says to begin with, the quickest lap since beside the one it was about, there alone, and how far its writer still is.
// Of no other corner: over all of them one unchanged day in six names one that did not move (studio/docs/refused-2026-09.md §38), and these were chosen before they were driven. One's own in Progress; of a
// driver one has reviewed, what one said oneself.
import { hundredths } from '../app/format'
import { beside } from '../community/api/beside'
import { reviewRequest } from '../community/api/reviews'
import { factsOf } from '../community/facts'
import { lapsOf, outlineOf, whoReads } from '../community/reader'
import type { Review, ReviewRequest } from '../community/types'
import { askCompare } from '../compare/ask'
import { Icon } from '../kit/Icon'
import { api } from '../social/api'
import { dayOf } from '../social/dayOf'
import { comparedOf } from '../social/learn'
import { to } from '../social/routes'
import { useAsync } from '../social/ui'
import { readMine } from './mine'
import { becameSaid, otherOf, saidThere, sinceOf } from './since'

const MOST = 3
export interface Row { q: ReviewRequest; v: Review; says: string; moved: boolean; /** Of that corner; '' where nothing was. */ words: string; left?: { ms: number; href: string } }
const s2 = (ms: number): string => `${hundredths(Math.abs(ms))}\u00a0s`
/** One's own requests, once for all the tracks of a page. */
let mine: { me: string; at: number; all: Promise<ReviewRequest[]> } | null = null
const HELD = 10_000
async function asked(handle: string | null, me: string, there: ReadonlySet<string>): Promise<ReviewRequest[]> {
  if (handle === null) return mineHeld(me)
  // By the laps they are about, before the last few are taken; one that cannot be read takes no other with it.
  const of = [...new Set((await beside(handle)).filter((b) => b.kind === 'review' && b.mine && b.lap && there.has(b.lap)).map((b) => b.of))].slice(-8)
  return (await Promise.all(of.map((id) => reviewRequest(id).catch(() => null)))).flatMap((q) => q ?? [])
}
export const mineHeld = (me: string): Promise<ReviewRequest[]> => { if (!mine || mine.me !== me || Date.now() - mine.at > HELD) { const all = readMine(); mine = { me, at: Date.now(), all }; all.catch(() => { mine = null }) } return mine.all }
/** `handle`: of whom, null for oneself. `but`: a request that is open on the page already. */
export async function rowsOf(o: { handle: string | null; me: string; trackId: string; vehicleClass: string; but?: string }): Promise<Row[]> {
  const days = await api.progress(o.handle ?? (await whoReads()).me!.handle), there = new Set(days.find((t) => t.track.id === o.trackId && t.vehicleClass === o.vehicleClass)?.laps.map((l) => l.id))
  const all = (await asked(o.handle, o.me, there)).filter((q) => q.id !== o.but && q.lap.track.id === o.trackId && q.lap.vehicleClass === o.vehicleClass).flatMap((q) => q.reviews.filter((v) => o.handle === null || v.by.id === o.me).map((v) => ({ q, v }))).sort((a, b) => b.v.at - a.v.at).slice(0, MOST)
  const bests = new Map<string, Promise<string | undefined>>()
  /** The writer's quickest lap there in the same class and weather. */
  const bestOf = (handle: string, q: ReviewRequest) => { const k = `${handle} ${q.lap.conditions}`, had = bests.get(k) ?? api.userLaps(handle, null, 100, { trackId: o.trackId }).then((p) => p.items.filter((l) => l.vehicleClass === q.lap.vehicleClass && l.conditions === q.lap.conditions && l.visibility !== 'private').sort((a, b) => a.lapTimeS - b.lapTimeS)[0]?.id); bests.set(k, had); return had }
  return Promise.all(all.map(async ({ q, v }): Promise<Row> => {
    const since = sinceOf(days, q.lap, v.at), their = await bestOf(v.by.handle, q).catch(() => undefined), laps = await lapsOf([q.lap.id, ...(since ? [since.id] : []), ...(their ? [their] : [])]), was = laps.get(q.lap.id), is = since && laps.get(since.id), it = their ? laps.get(their) : undefined
    const at = async (a: typeof was, b: typeof was) => (a && b && a.id !== b.id ? (await factsOf(a, b)).compared.rows.find((r) => r.n === v.first) : undefined)
    const [r, l] = await Promise.all([at(is ?? undefined, was), at(is ?? was, it)]), { says, moved } = becameSaid({ own: o.handle === null, since: !!since, other: otherOf(days, q.lap, v.at), row: r })
    // Where the corner is, on the lap the notes are of, by itself as its review has it: there may be no other to hold it against.
    const corner = await Promise.all([api.telemetry(q.lap.id), outlineOf(q.lap.track.id)]).then(([t, outline]) => askCompare({ laps: [t], ref: 0, outline })).then((x) => comparedOf(x, 0).compared.rows.find((c) => c.n === v.first), () => undefined)
    return { q, v, moved, words: saidThere(v, corner, q.lap.trace.lengthM), says: says[0]!.toUpperCase() + says.slice(1),
      ...(l && l.dMs >= l.levelMs ? { left: { ms: l.dMs, href: `${to.compare(l && it!.id, (is ?? was)!.id)}?p=c${v.first}` } } : {}) }
  }))
}
export default function Became(props: { handle: string | null; me: string; trackId: string; vehicleClass: string; but?: string; /** Read already, by a page that comes whole. */ rows?: Row[] }) {
  const got = useAsync(async () => props.rows ?? rowsOf(props), [props.handle, props.trackId, props.vehicleClass, props.but, props.rows], 'still'), all = props.rows ?? got.data
  if (!all?.length) return null
  return (
    <section class="cm-said" aria-label="What was advised, and what became of it">
      <h3>{props.handle === null ? 'What you were told, and what became of it' : 'What you told them, and what became of it'}</h3>
      <ul>{all.map(({ q, v, says, moved, words, left }) => {
        return (
          <li key={v.id}>
            <a class="cm-what" href={to.review(q.id)}><span class="cm-c">C{v.first}</span><span><b class={moved ? 'gain' : undefined}>{says}</b><small>{props.handle === null ? `${v.by.name}, ` : ''}{dayOf({ createdAt: v.at }).on}{words ? `: “${words}”` : ''}</small></span><Icon name="caret-right" size={16} /></a>
            {left ? <a class="cm-left" href={left.href}><Icon name="square-split-horizontal" size={18} />Still {s2(left.ms)} slower there than {props.handle === null ? v.by.name : 'you'}<Icon name="caret-right" size={16} /></a> : null}
          </li>
        )
      })}</ul>
    </section>
  )
}
