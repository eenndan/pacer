// What was posted from cameras on the day of a race has places of its own, and was taken for the race (SRV-98): its page says which it is, and leads there. Whoever looks "as anybody" is told of none (raceKeep.ts asks as they do).
import type { RaceHeads } from '../src/clubs/race'
import { daysText } from '../src/clubs/words'
import { useLive } from '../src/community/use'
import { isoOf } from '../src/days/when'
import { Icon } from '../src/kit/Icon'
import { openSheet } from '../src/kit/Sheet'
import { racesOf } from './raceKeep'
import './race.css'

const all_ = (p: RaceHeads) => [...p.items, ...(p.ahead ?? [])]
export default function RaceOf({ club, from, to, mine }: { club: string; from: string; to: string; /** The reader runs the club. */ mine?: boolean }) {
  const all = useLive(async () => all_(await racesOf(club)).filter((r) => r.on >= from && r.on <= to), [club, from, to], ['races']).data
  const today = isoOf(Date.now())
  // Planned as a day at the track, it had no way to its race but by the club's page (SRV-98).
  const add = all && mine && to >= today ? <p><button type="button" class="k-btn small" aria-haspopup="dialog" onClick={() => void import('./raceList').then(({ Begin }) => openSheet({ title: 'New race' }, (close) => <Begin club={club} on={from > today ? from : today} close={close} />))}><Icon name="flag-checkered" size={18} />Add a race</button></p> : null
  return <>{all?.length ? <ul class="rd-old">{all.map((r) => <li key={r.id}><a href={`#/race/${encodeURIComponent(r.id)}`}><Icon name="flag-checkered" size={20} /><span><b>{r.title} was timed by hand</b><span class="k-meta">{daysText(r.on, r.on)} · here are the laps that were posted, which do not count in it</span></span><Icon name="caret-right" size={18} /></a></li>)}</ul> : null}{add}</>
}
