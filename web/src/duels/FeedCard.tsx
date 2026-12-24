// A finished duel in Home (WEB-221).
import type { CardProps } from '../community/timeline'
import { Icon } from '../kit/Icon'
import { openSend } from '../community/actions'
import { to } from '../social/routes'
import { Arena } from './Arena'
import { openDuelForm } from './DuelForm'
import { ago, headline } from './words'
import './duels.css'

export default function FeedCard({ item: { duel: d, at } }: CardProps<'duel'>) {
  const href = to.duel(d.id)
  return (
    <article class="du-feed" aria-label={`Duel: ${headline(d)}`}>
      <header><span class="du-feed-mark"><Icon name="lightning" size={18} fill /></span><span><b>Duel</b> <span class="k-meta">{d.track.name} · {ago(at)}</span></span>{d.sample ? <span class="k-chip tag">Sample</span> : null}</header>
      <a class="du-feed-art" href={href} aria-label={`Open the duel: ${headline(d)}`}><Arena duel={d} small /><strong class="du-feed-line">{headline(d)}</strong></a>
      <div class="du-feed-acts">
        <button type="button" class="k-icon-btn" aria-label="Send this duel" onClick={(e) => void openSend({ kind: 'duel', id: d.id }, e.currentTarget)}><Icon name="paper-plane-tilt" /></button>
        <button type="button" class="k-btn small" onClick={() => void openDuelForm({ trackId: d.track.id, vehicleClass: d.vehicleClass })}>Start your own</button>
        {d.from.lap && d.to.lap ? <a class="k-btn small" href={to.compare(d.from.lap.id, d.to.lap.id)}><Icon name="square-split-horizontal" size={18} />Compare</a> : null}
      </div>
    </article>
  )
}
