// The way to what is left to win at a track (SRV-105): it stands corner by corner under the best lap there, and was looked for under Progress and under Goals by both who had a season to look back on.
import { lapTime } from '../app/format'
import { Icon } from '../kit/Icon'
import type { TrackProgress } from './contracts'
import { to } from './routes'

export function Left({ t }: { t: TrackProgress }) {
  const best = t.laps.reduce((a, b) => (b.lapTimeS < a.lapTimeS ? b : a))
  return <a class="fd-open" href={to.lap(best.id)}><Icon name="flag-checkered" size={20} /><span><b>What is left at {t.track.name}</b><span class="k-meta">Corner by corner, under your best {t.vehicleClass} lap, {lapTime(best.lapTimeS)}</span></span><Icon name="caret-right" size={16} /></a>
}
