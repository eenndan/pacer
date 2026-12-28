// A lap in a list to choose from (WEB-220): its line, its time, where and when.
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { TrackArt } from '../kit/TrackArt'
import type { LapPost } from '../community/types'
import { ago } from './when'
import './people.css'

/** `n`: the number it was chosen as, 0: not; `on` alone: one of one. */
export function LapRow(props: { post: LapPost; on?: boolean; n?: number; who?: boolean; disabled?: boolean; onClick: () => void }) {
  const { post: p, n } = props, on = props.on ?? !!n
  return (
    <button type="button" class="pp-row lr" aria-pressed={on} disabled={props.disabled} onClick={props.onClick}>
      <span class="lr-art" data-theme="dark"><TrackArt line={p.trace} />{props.who ? <Avatar user={p.author} size={24} /> : null}</span>
      <span class="pp-who"><LapTime s={p.lapTimeS} size="m" /><span class="k-meta">{p.toRecordS === 0 && !p.demo ? <b>Record · </b> : null}{props.who ? `${p.author.name} · ` : ''}{p.track.name} · {p.vehicleClass} · {ago(p.createdAt)}</span></span>
      <span class="pp-tick" aria-hidden="true">{n ? <b>{n}</b> : on ? <Icon name="check" size={16} /> : null}</span>
    </button>
  )
}
