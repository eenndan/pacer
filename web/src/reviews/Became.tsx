// What a coach said at this track, and what became of it (SRV-97.11): the corner each review says to begin with, the quickest lap since beside the one it was about, there alone, and how far its writer still is.
// Of no other corner: over all of them one unchanged day in six names one that did not move (studio/docs/refused-2026-09.md §38), and these were chosen before they were driven. One's own in Progress; of a
// driver one has reviewed, what one said oneself.
import { hundredths } from '../app/format'
import { beside } from '../community/api/beside'
import { reviewRequest, reviews } from '../community/api/reviews'
import { factsOf } from '../community/facts'
import { lapsOf } from '../community/reader'
import type { Review, ReviewRequest } from '../community/types'
import { Icon } from '../kit/Icon'
import { api } from '../social/api'
import { dayOf } from '../social/came'
import { to } from '../social/routes'
import { useAsync } from '../social/ui'

const MOST = 3, PAGES = 4
interface Row { q: ReviewRequest; v: Review; says: string; moved: boolean; left?: { ms: number; href: string } }
const s2 = (ms: number): string => `${hundredths(Math.abs(ms))}\u00a0s`
async function asked(handle: string | null): Promise<ReviewRequest[]> {
  if (handle !== null) return Promise.all([...new Set((await beside(handle)).filter((b) => b.kind === 'review' && b.mine).map((b) => b.of))].slice(-8).map(reviewRequest))
  const out: ReviewRequest[] = []
  for (let at: string | null = null, n = 0; n < PAGES; n++) { const p: Awaited<ReturnType<typeof reviews>> = await reviews('mine', at); out.push(...p.items); if (!(at = p.next)) break }
  return out
}
/** `handle`: of whom, null for oneself. `but`: a request that is open on the page already. */
async function rowsOf(o: { handle: string | null; me: string; trackId: string; vehicleClass: string; but?: string }): Promise<Row[]> {
  const all = (await asked(o.handle)).filter((q) => q.id !== o.but && q.lap.track.id === o.trackId && q.lap.vehicleClass === o.vehicleClass).flatMap((q) => q.reviews.filter((v) => o.handle === null || v.by.id === o.me).map((v) => ({ q, v }))).sort((a, b) => b.v.at - a.v.at).slice(0, MOST)
  const bests = new Map<string, Promise<string | undefined>>()
  /** The writer's quickest lap there in the same class and weather. */
  const bestOf = (handle: string, q: ReviewRequest) => { const k = `${handle} ${q.lap.conditions}`, had = bests.get(k) ?? api.userLaps(handle, null, 100, { trackId: o.trackId }).then((p) => p.items.filter((l) => l.vehicleClass === q.lap.vehicleClass && l.conditions === q.lap.conditions && l.visibility !== 'private').sort((a, b) => a.lapTimeS - b.lapTimeS)[0]?.id); bests.set(k, had); return had }
  return Promise.all(all.map(async ({ q, v }): Promise<Row> => {
    const since = q.after && q.after.createdAt > v.at ? q.after : null, their = await bestOf(v.by.handle, q).catch(() => undefined), laps = await lapsOf([q.lap.id, ...(since ? [since.id] : []), ...(their ? [their] : [])]), was = laps.get(q.lap.id), is = since && laps.get(since.id), it = their ? laps.get(their) : undefined
    const at = async (a: typeof was, b: typeof was) => (a && b && a.id !== b.id ? (await factsOf(a, b)).compared.rows.find((r) => r.n === v.first) : undefined)
    const [r, l] = await Promise.all([at(is ?? undefined, was), at(is ?? was, it)]), even = !!r && Math.abs(r.dMs) < r.levelMs
    return { q, v, moved: !!r && !even && r.dMs < 0, says: !since ? 'No lap here since, in the same weather' : !r ? 'No telling: GPS was not good enough there' : even ? 'No quicker there yet, as far as GPS can tell' : `${s2(r.dMs)} ${r.dMs < 0 ? 'quicker' : 'slower'} there since`,
      ...(l && l.dMs >= l.levelMs ? { left: { ms: l.dMs, href: `${to.compare(l && it!.id, (is ?? was)!.id)}?p=c${v.first}` } } : {}) }
  }))
}
export default function Became(props: { handle: string | null; me: string; trackId: string; vehicleClass: string; but?: string }) {
  const got = useAsync(() => rowsOf(props), [props.handle, props.trackId, props.vehicleClass, props.but], 'still')
  if (!got.data?.length) return null
  return (
    <section class="cm-said" aria-label="What was advised, and what became of it">
      <h3>{props.handle === null ? 'What you were told, and what became of it' : 'What you told them, and what became of it'}</h3>
      <ul>{got.data.map(({ q, v, says, moved, left }) => {
        const words = v.notes.find((n) => n.kind === 'try')?.text ?? v.summary
        return (
          <li key={v.id}>
            <a class="cm-what" href={to.review(q.id)}><span class="cm-c">C{v.first}</span><span><b class={moved ? 'gain' : undefined}>{says}</b><small>{props.handle === null ? `${v.by.name}, ` : ''}{dayOf({ createdAt: v.at }).on}{words ? `: “${words}”` : ''}</small></span><Icon name="caret-right" size={16} /></a>
            {left ? <a class="cm-left" href={left.href}><Icon name="square-split-horizontal" size={18} />{props.handle === null ? `${v.by.name} is ${s2(left.ms)} quicker there` : `You are ${s2(left.ms)} quicker there`}<Icon name="caret-right" size={16} /></a> : null}
          </li>
        )
      })}</ul>
    </section>
  )
}
