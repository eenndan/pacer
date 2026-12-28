// Beside a request, for whoever answers: how far its driver came here, and what became of what one told them before (SRV-97.11). "Am I better now?" is asked, and the page set the lap against one's own
// alone: four of five coaches saw nothing of the driver's earlier ones.
import type { ReviewRequest } from '../community/types'
import { Icon } from '../kit/Icon'
import { api } from '../social/api'
import { before, heldIn, sharedNote, wayOf } from '../social/came'
import { lined } from '../social/cameLines'
import { CameSaid } from '../social/CameSaid'
import { to } from '../social/routes'
import { useAsync } from '../social/ui'
import Became, { rowsOf } from './Became'
import '../social/came.css'

export default function Before({ q, me }: { q: ReviewRequest; me: string }) {
  const got = useAsync(async () => { const t = (await api.progress(q.lap.author.handle)).find((x) => x.track.id === q.lap.track.id && x.vehicleClass === q.lap.vehicleClass), w = t ? wayOf(t.laps) : null; if (!w || w.days.length < 2) return null; const [, rows] = await Promise.all([lined(heldIn(w)), rowsOf({ handle: q.lap.author.handle, me, trackId: q.lap.track.id, vehicleClass: q.lap.vehicleClass, but: q.id }).catch(() => [])]); return { w, rows } }, [q.id], 'still'), w = got.data?.w   // whole, so that the page moves once
  if (!w || w.days.length < 2) return null
  const was = before(w, w.last)
  return (
    <section class="cm-far" aria-label={`${q.lap.author.name} here so far`}>
      <h2 class="k-head">{q.lap.author.name} here so far</h2>
      <CameSaid way={w} />
      {was ? <a class="cm-left" href={to.compare(was.best.id, w.last.best.id)}><Icon name="square-split-horizontal" size={18} />{w.since ? `Their last ${w.top.best.conditions.toLowerCase()} day` : 'Their last day'} beside {was.on}<Icon name="caret-right" size={16} /></a> : null}
      {sharedNote(w) ? <p class="cm-why">{sharedNote(w)}</p> : null}
      <Became handle={q.lap.author.handle} me={me} trackId={q.lap.track.id} vehicleClass={q.lap.vehicleClass} but={q.id} rows={got.data!.rows} />
    </section>
  )
}
