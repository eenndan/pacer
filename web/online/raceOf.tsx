// What was posted from cameras on the day of a race has places of its own, and was taken for the race (SRV-98): its page says which it is, and leads there. Whoever looks "as anybody" is told of none (raceKeep.ts asks as they do).
import type { RaceHeads } from '../src/clubs/race'
import { daysText } from '../src/clubs/words'
import { useLive } from '../src/community/use'
import { Icon } from '../src/kit/Icon'
import { racesOf } from './raceKeep'
import './race.css'

const all_ = (p: RaceHeads) => [...p.items, ...(p.ahead ?? [])]
export default function RaceOf({ club, from, to }: { club: string; from: string; to: string }) {
  const all = useLive(async () => all_(await racesOf(club)).filter((r) => r.on >= from && r.on <= to), [club, from, to], ['races']).data
  return all?.length ? <ul class="rd-old">{all.map((r) => <li key={r.id}><a href={`#/race/${encodeURIComponent(r.id)}`}><Icon name="flag-checkered" size={20} /><span><b>{r.title} was timed by hand</b><span class="k-meta">{daysText(r.on, r.on)} · here are the laps that were posted, which do not count in it</span></span><Icon name="caret-right" size={18} /></a></li>)}</ul> : null
}
