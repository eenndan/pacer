// The quickest lap of a club, right under its name (SRV-101): three organisers looked for it, to read it out or to send it, and went down two screens and more. The leaderboard stays where it is, one press away.
import { Avatar } from '../kit/Avatar'
import { Skeleton } from '../kit/controls'
import { LapTime } from '../kit/marks'
import { gently } from '../kit/theme'
import { boardNear } from '../boards/places'
import { to } from './routes'
import { day, useAsync } from './ui'

/** `at`: where it is asked for: the club's home, or the first track its drivers have a lap at. */
export function Quickest(props: { club: string; at: { id: string; name: string } }) {
  const { club, at } = props, d = useAsync(async () => { const { rows, total } = await boardNear(at.id, { clubId: club }, { first: 2 }); return { p: rows[0]?.post, total } }, [club, at.id], 'still')
  if (d.error) return null
  if (!d.data) return <Skeleton h={74} radius={14} />   // its place is kept: what is under it moved from under the finger
  const { p, total } = d.data
  if (!p) return null
  // To the leaderboard of its class: of another, somebody else stood first.
  const down = () => { location.replace(to.club(club, new URLSearchParams({ track: at.id, class: p.vehicleClass }).toString())); const h = document.getElementById('cl-board'); h?.scrollIntoView({ block: 'start', behavior: gently() }); h?.setAttribute('tabindex', '-1'); h?.focus({ preventScroll: true }) }
  return (
    <div class="cb-top">
      <a href={to.lap(p.id)}><Avatar user={p.author} size={44} /><span><b>{p.mine ? 'You' : p.author.name}</b><span class="k-meta">Quickest of the club at {at.name} · {p.vehicleClass} · Posted {day(p.createdAt)}</span></span><LapTime s={p.lapTimeS} size="m" /></a>
      {total > 1 ? <button type="button" class="k-btn small" onClick={down}>Leaderboard</button> : null}
    </div>
  )
}
