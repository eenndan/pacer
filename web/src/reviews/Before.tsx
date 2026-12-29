// Beside a request, for whoever answers: how far its driver came here, and what became of what one told them before (SRV-97.11). "Am I better now?" is asked, and the page set the lap against one's own
// alone: four of five coaches saw nothing of the driver's earlier ones.
import type { ReviewRequest } from '../community/types'
import { Icon } from '../kit/Icon'
import { api } from '../social/api'
import { before, heldIn, sharedNote, sinceSaid, wayOf } from '../social/came'
import { lined } from '../social/cameLines'
import { CameSaid } from '../social/CameSaid'
import { to } from '../social/routes'
import { useAsync } from '../social/ui'
import Became, { rowsOf } from './Became'
import '../social/came.css'

export default function Before({ q, me }: { q: ReviewRequest; me: string }) {
  const got = useAsync(async () => { const t = (await api.progress(q.lap.author.handle)).find((x) => x.track.id === q.lap.track.id && x.vehicleClass === q.lap.vehicleClass), w = t ? wayOf(t.laps) : null; if (!w) return { w, rows: [] }; const [, rows] = await Promise.all([lined(heldIn(w)), rowsOf({ handle: q.lap.author.handle, me, trackId: q.lap.track.id, vehicleClass: q.lap.vehicleClass, but: q.id }).catch(() => [])]); return { w, rows } }, [q.id], 'still'), w = got.data?.w
  const was = w && before(w, w.last)
  // Its head is there from the start and as tall as ever: a card that came late pushed the field one was writing in out from under the finger.
  return (
    <details class="cm-far">
      <summary><span><b>{q.lap.author.name} here so far</b><small>{w ? sinceSaid(w).says : got.data ? 'No other lap you can see' : got.error ? 'That could not be read' : '\u00a0'}</small></span><Icon name="caret-down" size={16} /></summary>
      {w ? <>
        <CameSaid way={w} />
        {was ? <a class="cm-left" href={to.compare(was.best.id, w.last.best.id)}><Icon name="square-split-horizontal" size={18} />{w.since ? `Their last ${w.top.best.conditions.toLowerCase()} day` : 'Their last day'} beside {was.on}<Icon name="caret-right" size={16} /></a> : null}
        {sharedNote(w) ? <p class="cm-why">{sharedNote(w)}</p> : null}
        <Became handle={q.lap.author.handle} me={me} trackId={q.lap.track.id} vehicleClass={q.lap.vehicleClass} but={q.id} rows={got.data!.rows} />
        <a class="cm-left" href={`${to.user(q.lap.author.handle)}?progress`}><Icon name="chart-line" size={18} />All of {q.lap.author.name.split(' ')[0]}’s days, and all you told them<Icon name="caret-right" size={16} /></a>
      </> : null}
    </details>
  )
}
