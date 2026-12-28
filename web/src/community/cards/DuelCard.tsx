// A finished duel in Home (WEB-221).
import type { CardProps } from '../timeline'
import { Icon } from '../../kit/Icon'
import { openSend } from '../send'
import { to } from '../../social/routes'
import { Arena } from '../../duels/Arena'
import { openDuelForm } from '../../duels/DuelForm'
import { ago, headline, leftOf, otherOf } from '../../duels/words'
import type { Extra } from './kinds'
import '../../duels/duels.css'

export default function DuelCard({ item: { duel: d, at }, i, n, leave }: CardProps<'duel'> & Extra) {
  const href = to.duel(d.id), left = leftOf(d), first = d[left].lap, second = d[otherOf(left)].lap
  return (
    <article class="fd-card fd-post du-feed" tabIndex={-1} aria-posinset={i + 1} aria-setsize={n} aria-label={`Duel: ${headline(d)}`}>
      <header><span class="du-feed-mark"><Icon name="lightning" size={18} fill /></span><span><b>Duel</b> <span class="k-meta">{d.track.name} · {ago(at)}</span></span>{d.sample ? <span class="k-chip tag">Sample</span> : null}</header>
      <a class="du-feed-art" href={href} onClick={leave} aria-label={`Open the duel: ${headline(d)}`}><Arena duel={d} small /><strong class="du-feed-line">{headline(d)}</strong></a>
      <div class="du-feed-acts">
        <button type="button" class="k-icon-btn" aria-label="Send this duel" onClick={(e) => void openSend({ kind: 'duel', id: d.id }, e.currentTarget)}><Icon name="paper-plane-tilt" /></button>
        <button type="button" class="k-btn small" onClick={() => void openDuelForm({ trackId: d.track.id, vehicleClass: d.vehicleClass })}>Start your own</button>
        {first && second ? <a class="k-btn small" href={`${to.compare(first.id, second.id)}?of=${d.id}`}><Icon name="square-split-horizontal" two size={18} />Compare</a> : null}
      </div>
    </article>
  )
}
