// The reader's clubs, on their own page (WEB-256).
import { api } from '../social/api'
import { to } from '../social/routes'
import { useAsync } from '../social/ui'
import { Chip } from '../kit/controls'
import './clubs.css'

export default function MyClubs() {
  const d = useAsync(() => api.clubs(), [])
  if (!d.data) return null
  const mine = d.data.filter((c) => c.member)
  return <div class="cb-mine" role="group" aria-label="My clubs">{mine.map((c) => <Chip key={c.id} icon="users" href={to.club(c.id)}>{c.name}{c.sample ? ' · Sample' : ''}</Chip>)}<Chip icon={mine.length ? undefined : 'users'} href="#/clubs">{mine.length ? 'All clubs' : 'Find a club'}</Chip></div>
}
