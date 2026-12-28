// One's clubs where conversations are looked for (SRV-101): every organiser who walked went to Messages for theirs, as to a group in WhatsApp, and read "No conversations yet".
import { Icon } from '../kit/Icon'
import { myClubs } from '../social/lists'
import { to } from '../social/routes'
import { plural, useAsync } from '../social/ui'
import './sign.css'

export default function MyRows() {
  const d = useAsync(() => myClubs(), [])
  return <>{(d.data ?? []).slice(0, 3).map((c) => (
    <a key={c.id} class="ms-row" href={to.club(c.id)}><span class="cb-sign" aria-hidden="true"><Icon name="users" size={26} /></span>
      <span class="ms-what"><b>{c.name}</b><span class="ms-last"><span>Your club · {plural(c.members, 'driver')}{c.sample ? ' · Sample' : ''}</span></span></span></a>
  ))}{(d.data?.length ?? 0) > 3 ? <a class="ms-row" href="#/clubs"><span class="cb-sign" aria-hidden="true"><Icon name="users" size={26} /></span><span class="ms-what"><b>All clubs</b></span></a> : null}</>
}
