// The reader's clubs, on their own page (WEB-256).
import { myClubs } from '../social/lists'
import { to } from '../social/routes'
import { Later, useAsync } from '../social/ui'
import { Chip } from '../kit/controls'
import './clubs.css'

const drivers = () => import('../drivers/Mark')
export default function MyClubs() {
  const d = useAsync(() => myClubs(), [])
  if (!d.data) return null
  const mine = d.data
  return <div class="cb-mine" role="group" aria-label="My drivers and clubs"><Later quiet load={drivers} with={{}} />{mine.map((c) => <Chip key={c.id} icon="users" href={to.club(c.id)}>{c.name}{c.sample ? ' · Sample' : ''}</Chip>)}{mine.length ? null : <Chip icon="users" href="#/clubs">Find a club</Chip>}</div>
}
