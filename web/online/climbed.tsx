// Who of a club got quicker this year at one track and in one class (SRV-98; two of two looked for it in all five parts of the page): whose best day there is of this year, and by how much it is quicker than their first, in the very words of
// their Progress (src/social/came.ts). Of whoever is no quicker it is said how many they are, and not who. For who is in the club; of public laps alone, as the ranking over it, but for one's own row, which is one's own Progress.
import type { ClubCame } from '../src/community/types'
import { Avatar } from '../src/kit/Avatar'
import { useState } from 'preact/hooks'
import { FAR_S } from '../src/compare/apart'
import { api } from '../src/social/api'
import { lined } from '../src/social/cameLines'
import { risen, sharedNote, sinceSaid, type Two, wayOf } from '../src/social/came'
import type { User, VehicleClass } from '../src/social/contracts'
import { to } from '../src/social/routes'
import { plural, useAsync } from '../src/social/ui'
import { ask } from './wire'

const FEW = 5, /** So many near ones have their lines read; of the others it is not said that they are quicker. */ NEAR = 20, year = (at: number): number => new Date(at).getFullYear()
export default function Climbed({ club, track, cls, me }: { club: string; track: string; cls: VehicleClass; me: User | null }) {
  const [open, all] = useState(false), d = useAsync(async () => {
    const [them, mine] = await Promise.all([ask<ClubCame[]>('more/clubs/came', [club, track, cls]), me ? api.progress(me.handle).catch(() => []) : []]), own = mine.find((t) => t.track.id === track && t.vehicleClass === cls)?.laps
    const got = them.flatMap(({ user, laps }) => { const w = wayOf(user.id === me?.id && own ? own : laps); return w && year(Math.max(w.last.at, ...laps.map((l) => l.createdAt))) === year(Date.now()) ? [{ user, w }] : [] })
    await lined(got.flatMap(({ w }): Two[] => (w.first !== w.top && w.first.best.lapTimeS - w.top.best.lapTimeS < FAR_S ? [[w.first.best, w.top.best]] : [])).slice(0, NEAR))
    return got
  }, [club, track, cls, me?.id]).data
  if (!d?.length) return null
  const rows = d.flatMap(({ user, w }) => { const top = risen(w); return top && year(top.at) === year(Date.now()) ? [{ user, w, by: w.first.best.lapTimeS - top.best.lapTimeS, top }] : [] }).sort((a, b) => b.by - a.by), once = d.filter(({ w }) => w.days.length < 2).length, same = d.length - rows.length - once
  const says = [same ? `${same === 1 ? 'One' : same}${rows.length ? ' more' : ''} ${same === 1 ? 'was' : 'were'} there this year and no quicker than before, as far as GPS can tell.` : '', once ? once === d.length ? 'Everybody has one day here so far.' : `${once === 1 ? 'One has' : `${once} have`} one day here so far.` : ''].filter(Boolean).join(' ')
  return (
    <section class="cb-up" aria-labelledby="cb-up">
      <h3 id="cb-up">Who got quicker this year</h3>
      {rows.length ? <ul class="gr-people">{rows.slice(0, open ? undefined : FEW).map(({ user, w, top }) => <li key={user.id}><a href={to.lap(top.best.id)}><Avatar user={user} size={44} /><span><b>{user.id === me?.id ? 'You' : user.name}</b><span class="k-meta">{sinceSaid(w).says}</span></span></a></li>)}</ul> : null}
      {rows.length > FEW && !open ? <button type="button" class="k-btn small" onClick={() => all(true)}>Show all {plural(rows.length, 'driver')}</button> : null}
      <p class="k-meta">{says} {rows.length ? sharedNote(rows[0]!.w) : ''}</p>
    </section>
  )
}
