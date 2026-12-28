// The badges on a profile (WEB-216): a row of those earned, and a sheet with all there are, how each is got and what it was got with.
import { useLive } from '../community/use'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { ago } from '../kit/time'
import { to } from '../social/routes'
import { failed } from '../social/ui'
import { toast } from '../kit/toast'
import './badges.css'
import type { Badge } from './earn'
import { BADGES, badges, showBadge } from './load'

const Medal = (props: { b: Badge; size?: number }) => <span class={`bg-medal ${props.b.got ? 'got' : ''}`} style={{ '--m': `${props.size ?? 44}px` }}><Icon name={props.b.icon} fill={props.b.got} size={Math.round((props.size ?? 44) * 0.5)} /></span>

function All(props: { handle: string; close: () => void }) {
  const { data: d } = useLive(() => badges(props.handle), [props.handle], BADGES)
  if (!d) return <span class="k-skel" style={{ height: '320px' }} />
  const flip = (b: Badge) => void showBadge(b.kind, d.off.includes(b.kind)).catch((e) => toast(failed(e), { bad: true }))
  return (
    <>
      <p class="bg-months"><b>{d.months}</b><span><span class="k-head">{d.months === 1 ? 'Month driven' : 'Months driven'}</span><span class="k-meta">Months with a shared lap. It only counts up.</span></span></p>
      {d.all.some((b) => b.got) ? null : <p class="k-meta">{d.mine ? 'No badge yet. This is how each is got:' : 'No badge yet'}</p>}
      <ul class="bg-all">
        {[...d.all].sort((a, b) => Number(b.got) - Number(a.got)).map((b) => (
          <li key={b.kind} class={b.got ? 'got' : ''}>
            <Medal b={b} />
            <span class="bg-what"><b>{b.title}</b>
              <span class="k-meta">{b.got && b.with ? b.with : b.how}{b.at ? ` · ${ago(b.at)}` : ''}</span>
              {b.progress ? <span class="bg-bar" role="img" aria-label={`${b.progress.n} of ${b.progress.of}`}><i style={{ width: `${(100 * b.progress.n) / b.progress.of}%` }} /><em>{b.progress.n} of {b.progress.of}</em></span> : null}
            </span>
            {b.lap ? <a class="k-icon-btn" href={to.lap(b.lap.id)} aria-label={`The lap of ${b.title}`} onClick={props.close}><Icon name="caret-right" size={20} /></a> : null}
            {d.mine && b.got ? <button type="button" class="k-icon-btn" aria-pressed={!d.off.includes(b.kind)} aria-label={`Show ${b.title} on my profile`} title="Show on my profile" onClick={() => flip(b)}><Icon name={d.off.includes(b.kind) ? 'eye-slash' : 'eye'} size={20} /></button> : null}
          </li>
        ))}
      </ul>
    </>
  )
}

export function BadgeRow(props: { handle: string; name: string }) {
  const { data: d } = useLive(() => badges(props.handle), [props.handle], BADGES)
  if (!d) return <span class="bg-row" aria-hidden="true"><span class="k-skel" style={{ width: '220px', height: '44px', borderRadius: '22px' }} /></span>
  // One month is what everybody has who just began: it said nothing to anybody (SRV-97).
  const months = d.months > 1 ? d.months : 0
  if (!months && !d.shown.length && !(d.mine && d.months)) return null
  return (
    <button type="button" class="bg-row" aria-haspopup="dialog" aria-label={`Badges: ${[...(months ? [`${months} months driven`] : []), ...d.shown.map((b) => b.title)].join(', ') || (d.all.some((b) => b.got) ? 'not shown' : 'none yet')}`} onClick={() => void openSheet({ title: 'Badges', class: 'bg-sheet' }, (close) => <All handle={props.handle} close={close} />)}>
      <span class="bg-n">{months ? <><b>{months}</b><span>months driven</span></> : d.all.some((b) => b.got) ? 'Badges' : 'Badges: none yet'}</span>
      {d.shown.map((b) => <span key={b.kind} title={b.title}><Medal b={b} /></span>)}
      <Icon name="caret-right" size={16} />
    </button>
  )
}
