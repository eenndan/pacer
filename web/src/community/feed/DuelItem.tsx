// A duel's result in the feed. Its owner may redraw it: the file is the whole card.
import { Avatar } from '../../kit/Avatar'
import { DeltaPill, LapTime } from '../../kit/marks'
import { to } from '../../social/routes'
import type { CardProps } from '../timeline'
import type { Duel, DuelSide } from '../types'
import { Head } from './Head'

const Half = ({ d, side }: { d: Duel; side: 'from' | 'to' }) => {
  const s: DuelSide = d[side]
  return <span class={d.winner === side ? 'won' : d.winner === 'level' ? undefined : 'lost'}><Avatar user={s.user} size={56} ring={d.winner === side ? 'record' : undefined} /><b>{d.me === side ? 'You' : s.user.name}</b>{s.lap ? <LapTime s={s.lap.lapTimeS} size="l" /> : null}</span>
}
export default function DuelItem({ item: { duel: d }, i, n }: CardProps<'duel'>) {
  const win = d.winner === 'to' ? d.to : d.from, gap = d.from.lap && d.to.lap ? Math.abs(d.from.lap.lapTimeS - d.to.lap.lapTimeS) : null
  return (
    <article class="ci" aria-posinset={i + 1} aria-setsize={n} aria-label={`${d.from.user.name} against ${d.to.user.name}: ${d.winner === 'level' ? 'level' : `${win.user.name} won`}`}>
      <Head user={win.user} at={d.decidedAt ?? d.endsAt} what="Duel" sample={d.sample} />
      <a class="ci-duel" data-theme="dark" href={to.duel(d.id)}>
        <Half d={d} side="from" />
        <span class="mid">{d.format === 'corners' ? <span>{d.from.score} : {d.to.score}<br /><span class="k-meta">corners</span></span> : gap === null ? null : <DeltaPill s={-gap} size="l" />}</span>
        <Half d={d} side="to" />
      </a>
      <span class="k-meta">{d.track.name} · {d.vehicleClass}</span>
    </article>
  )
}
