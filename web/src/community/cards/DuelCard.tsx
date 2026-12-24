// A duel on Home (WEB-213; community.md §4.5): two people, one track, who leads and until when.
import { Avatar } from '../../kit/Avatar'
import { Icon } from '../../kit/Icon'
import { DeltaPill, LapTime } from '../../kit/marks'
import { ago } from '../../kit/when'
import { to } from '../../social/routes'
import type { CardProps } from '../timeline'
import type { Extra } from './kinds'

const left = (ms: number): string => (ms > 1728e5 ? `${Math.ceil(ms / 864e5)} days left` : ms > 36e5 ? `${Math.ceil(ms / 36e5)} h left` : 'Ends soon')
export default function DuelCard(props: CardProps<'duel'> & Extra) {
  const d = props.item.duel, now = Date.now(), over = d.state === 'finished', lead = d.from.lap && d.to.lap && d.format === 'best' ? d.from.lap.lapTimeS - d.to.lap.lapTimeS : null
  const side = (s: typeof d.from, which: 'from' | 'to') => (
    <span class={`fd-duel-side ${which === 'from' ? 'me' : 'rival'} ${over && d.winner === which ? 'won' : ''}`}>
      <Avatar user={s.user} size={64} />{over && d.winner === which ? <Icon name="crown" fill size={22} class="fd-crown" /> : null}
      <b>{d.me === which ? 'You' : s.user.name}</b>{s.lap ? <LapTime s={s.lap.lapTimeS} size="m" /> : <span class="k-meta">No lap yet</span>}
    </span>
  )
  return (
    <article class="fd-card fd-post fd-duel" tabIndex={-1} aria-posinset={props.i + 1} aria-setsize={props.n} aria-label={`Duel: ${d.from.user.name} against ${d.to.user.name}`}>
      <a href={to.duel(d.id)} onClick={props.leave} data-theme="dark">
        <span class="fd-duel-what"><Icon name="lightning" fill size={18} />{over ? `Duel, ended ${ago(d.decidedAt ?? d.endsAt)}` : 'Duel'} · {d.track.name} · {d.vehicleClass}</span>
        <span class="fd-duel-two">{side(d.from, 'from')}<span class="fd-duel-mid">{lead === null ? <b>vs</b> : <DeltaPill s={lead} level={0.0005} />}<span class="k-meta">{over ? null : left(d.endsAt - now)}</span></span>{side(d.to, 'to')}</span>
      </a>
    </article>
  )
}
