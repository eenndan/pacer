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
import { across, becameSaid, heldTo, saidThere } from './since'

/** Corners, not tips: of three tips for C4 and one each for two others the one that had helped most was the first to go (SRV-97.23). */
const MOST = 4
export interface Row { q: ReviewRequest; v: Review; /** Nothing was driven since it was said last: it is still to be tried, whatever was said of that corner before has brought. */ fresh: boolean; /** When that corner was named first, if this was not the first time: against the lap of then it is held. */ first?: number; says: string; moved: boolean; /** Of that corner; '' where nothing was. */ words: string; left?: { ms: number; href: string } }
const s2 = (ms: number): string => `${hundredths(Math.abs(ms))}\u00a0s`
/** One's own requests, once for all the tracks of a page. */
let mine: { me: string; at: number; all: Promise<ReviewRequest[]> } | null = null
const HELD = 10_000
async function asked(handle: string | null, me: string, there: ReadonlySet<string>): Promise<ReviewRequest[]> {
  if (handle === null) return mineHeld(me)
  // By the laps they are about, before the last few are taken; one that cannot be read takes no other with it.
  const of = [...new Set((await beside(handle)).filter((b) => b.kind === 'review' && b.mine && b.lap && there.has(b.lap)).map((b) => b.of))].slice(-16)
  return (await Promise.all(of.map((id) => reviewRequest(id).catch(() => null)))).flatMap((q) => q ?? [])
}
export const mineHeld = (me: string): Promise<ReviewRequest[]> => { if (!mine || mine.me !== me || Date.now() - mine.at > HELD) { const all = readMine(); mine = { me, at: Date.now(), all }; all.catch(() => { mine = null }) } return mine.all }
/** `handle`: of whom, null for oneself. `but`: a request that is open on the page already. */
export async function rowsOf(o: { handle: string | null; me: string; trackId: string; vehicleClass: string; but?: string }): Promise<Row[]> {
  const own = (await api.progress(o.handle ?? (await whoReads()).me!.handle)).find((t) => t.track.id === o.trackId && t.vehicleClass === o.vehicleClass)?.laps ?? [], there = new Set(own.map((l) => l.id))
  const all = (await asked(o.handle, o.me, there)).filter((q) => q.id !== o.but && q.lap.track.id === o.trackId && q.lap.vehicleClass === o.vehicleClass).flatMap((q) => q.reviews.filter((v) => o.handle === null || v.by.id === o.me).map((v) => ({ q, v }))).sort((a, b) => b.v.at - a.v.at)
  // A line for each corner, by the last thing said of it; two coaches each have their own, as each of them reads it.
  const key = ({ v }: { v: Review }) => `${v.by.id} ${v.first}`, corners = [...new Set(all.map(key))].slice(0, MOST).map((k) => { const of = all.filter((x) => key(x) === k); return { ...of[0]!, began: of.at(-1)! } })
  const bests = new Map<string, Promise<string | undefined>>()
  /** The writer's quickest lap there in the same class and weather. */
  const bestOf = (handle: string, lap: ReviewRequest['lap']) => { const k = `${handle} ${lap.conditions}`, had = bests.get(k) ?? api.userLaps(handle, null, 100, { trackId: o.trackId }).then((p) => p.items.filter((l) => l.vehicleClass === lap.vehicleClass && l.conditions === lap.conditions && l.visibility !== 'private').sort((a, b) => a.lapTimeS - b.lapTimeS)[0]?.id); bests.set(k, had); return had }
  return Promise.all(corners.map(async ({ q, v, began }): Promise<Row> => {
    const held = heldTo(own, began.q.lap, began.v.at), laps = await lapsOf([q.lap.id, held.was, ...held.since.map((l) => l.id)]), was = laps.get(held.was), then = held.since.flatMap((l) => laps.get(l.id) ?? [])
    // The driver's quickest of these days, beside the writer's best in that weather.
    const is = [...then].sort((a, b) => a.lapTimeS - b.lapTimeS)[0], now = is ?? laps.get(q.lap.id), their = now && await bestOf(v.by.handle, now).catch(() => undefined), it = their ? (await lapsOf([their])).get(their) : undefined
    const at = async (a: typeof was, b: typeof was) => (a && b && a.id !== b.id ? (await factsOf(a, b)).compared.rows.find((r) => r.n === v.first) : undefined)
    const [r, l] = await Promise.all([Promise.all(then.map((x) => at(x, was))).then((all) => across(all.flatMap((x) => x ?? []))), at(now, it)]), { says, moved } = becameSaid({ own: o.handle === null, since: !!held.since.length, other: held.other, row: r })
    // Where the corner is, on the lap the notes are of, by itself as its review has it: there may be no other to hold it against.
    const corner = await Promise.all([api.telemetry(q.lap.id), outlineOf(q.lap.track.id)]).then(([t, outline]) => askCompare({ laps: [t], ref: 0, outline })).then((x) => comparedOf(x, 0).compared.rows.find((c) => c.n === v.first), () => undefined)
    return { q, v, moved, fresh: !heldTo(own, q.lap, v.at).since.length, ...(began.v !== v ? { first: began.v.at } : {}), words: saidThere(v, corner, q.lap.trace.lengthM), says: says[0]!.toUpperCase() + says.slice(1),
      ...(l && l.dMs >= l.levelMs ? { left: { ms: l.dMs, href: `${to.compare(it!.id, now!.id)}?p=c${v.first}` } } : {}) }
  }))
}
export default function Became(props: { handle: string | null; me: string; trackId: string; vehicleClass: string; but?: string; /** Read already, by a page that comes whole. */ rows?: Row[] }) {
  const got = useAsync(async () => props.rows ?? rowsOf(props), [props.handle, props.trackId, props.vehicleClass, props.but, props.rows], 'still'), all = props.rows ?? got.data
  if (!all?.length) return null
  return (
    <section class="cm-said" aria-label="What was advised, and what became of it">
      <h3>{props.handle === null ? 'What you were told, and what became of it' : 'What you told them, and what became of it'}</h3>
      <ul>{all.map(({ q, v, first, says, moved, words, left }) => {
        return (
          <li key={v.id}>
            <a class="cm-what" href={to.review(q.id)}><span class="cm-c">C{v.first}</span><span><b class={moved ? 'gain' : undefined}>{says}</b><small>{props.handle === null ? `${v.by.name}, ` : ''}{dayOf({ createdAt: v.at }).on}{first && dayOf({ createdAt: first }).on !== dayOf({ createdAt: v.at }).on ? `, first on ${dayOf({ createdAt: first }).on}` : ''}{words ? `: “${words}”` : ''}</small></span><Icon name="caret-right" size={16} /></a>
            {left ? <a class="cm-left" href={left.href}><Icon name="square-split-horizontal" size={18} />Still {s2(left.ms)} slower there than {props.handle === null ? v.by.name : 'you'}<Icon name="caret-right" size={16} /></a> : null}
          </li>
        )
      })}</ul>
    </section>
  )
}
