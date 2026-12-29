// What was advised last and is no quicker yet, where one looks for what to work on (SRV-97.16): "Next session" was empty for two of two whose coach had said "work on this first". It leads to the review, which has the way to keep it.
import { useState } from 'preact/hooks'
import { hundredths } from '../app/format'
import { whoReads } from '../community/reader'
import { Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { to } from '../social/routes'
import { useAsync } from '../social/ui'
import { mineHeld, rowsOf, type Row } from './Became'

const PLACES = 3
/** Of the last tracks and classes one was advised at, the newest first; not what has helped already, nor who is muted or invented. */
async function last(found: () => void): Promise<Row | false> {
  const who = await whoReads()
  if (!who.me) return false
  const told = (await mineHeld(who.me.id)).flatMap((q) => q.reviews.filter((v) => !v.sample && !who.muted(v.by.id)).map((v) => ({ q, at: v.at }))).sort((a, b) => b.at - a.at), at = new Map(told.map(({ q }) => [`${q.lap.track.id} ${q.lap.vehicleClass}`, q.lap] as const))
  if (at.size) found()
  for (const lap of [...at.values()].slice(0, PLACES)) { const r = (await rowsOf({ handle: null, me: who.me.id, trackId: lap.track.id, vehicleClass: lap.vehicleClass })).find((x) => (!x.moved || x.fresh) && !x.v.sample && !who.muted(x.v.by.id)); if (r) return r }
  return false
}
export default function Advised() {
  const [some, see] = useState(false), got = useAsync(() => last(() => see(true)), [], 'still'), r = got.data
  if (some && r === null && !got.error) return <Skeleton h={92} />
  return r ? <a class="fd-open" style={{ paddingBlock: 'var(--s2)' }} href={to.review(r.q.id)}><Icon name="flag-checkered" size={20} /><span><b>C{r.v.first}</b> at {r.q.lap.track.name}{r.words ? `: “${r.words}”` : ''}<small class="k-meta" style={{ display: 'block' }}>{r.fresh && r.moved ? 'No lap here since' : r.says}. {r.left ? `Still ${hundredths(r.left.ms)}\u00a0s slower there than ${r.v.by.name}` : `Said by ${r.v.by.name}`}</small></span><Icon name="caret-right" size={16} /></a> : null
}
