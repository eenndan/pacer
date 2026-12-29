// Who of a club got quicker this year at one track and in one class (SRV-98; two of two looked for it in all five parts of the page). By the rule that says it everywhere (src/social/came.ts): the first day against the best since, in one
// weather, and by more than GPS leaves open. Of whoever is no quicker it is said how many they are, and not who. For who is in the club; of public laps alone, as the ranking over it.
import type { ClubCame } from '../src/community/types'
import { Avatar } from '../src/kit/Avatar'
import { useState } from 'preact/hooks'
import { lined } from '../src/social/cameLines'
import { heldIn, risen, sharedNote, wayOf } from '../src/social/came'
import type { VehicleClass } from '../src/social/contracts'
import { secs } from '../src/social/quicker'
import { to } from '../src/social/routes'
import { plural, useAsync } from '../src/social/ui'
import { ask } from './wire'

const FEW = 5
export default function Climbed({ club, track, cls, me }: { club: string; track: string; cls: VehicleClass; me: string }) {
  const [open, all] = useState(false), d = useAsync(async () => {
    const got = (await ask<ClubCame[]>('more/clubs/came', [club, track, cls])).flatMap(({ user, laps }) => { const w = wayOf(laps); return w ? [{ user, w }] : [] })
    await lined(got.flatMap(({ w }) => heldIn(w, 0)))
    return got
  }, [club, track, cls]).data
  if (!d?.length) return null
  const rows = d.flatMap(({ user, w }) => { const top = risen(w); return top ? [{ user, w, top, by: w.first.best.lapTimeS - top.best.lapTimeS }] : [] }).sort((a, b) => b.by - a.by), once = d.filter(({ w }) => w.days.length < 2).length, same = d.length - rows.length - once
  const says = [same ? `${same === 1 ? 'One' : same}${rows.length ? ' more' : ''} came back and ${same === 1 ? 'was' : 'were'} no quicker.` : '', once ? once === d.length ? 'Everybody has one day here so far this year.' : `${once === 1 ? 'One has' : `${once} have`} one day here so far.` : ''].filter(Boolean).join(' ')
  return (
    <section class="cb-up" aria-labelledby="cb-up">
      <h3 id="cb-up">Who got quicker this year</h3>
      {rows.length ? <ul class="gr-people">{rows.slice(0, open ? undefined : FEW).map(({ user, w, top, by }) => <li key={user.id}><a href={to.lap(top.best.id)}><Avatar user={user} size={44} /><span><b>{user.id === me ? 'You' : user.name}</b><span class="k-meta">{secs(by)} quicker than on {w.first.on}, the first day{w.rained ? ` in the ${top.best.conditions.toLowerCase()}` : ''}</span></span></a></li>)}</ul> : null}
      {rows.length > FEW && !open ? <button type="button" class="k-btn small" onClick={() => all(true)}>Show all {plural(rows.length, 'driver')}</button> : null}
      <p class="k-meta">{says} {rows.length ? sharedNote(rows[0]!.w) : ''}</p>
    </section>
  )
}
