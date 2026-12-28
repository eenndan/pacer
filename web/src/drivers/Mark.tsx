// The way to one's own drivers from one's own page (SRV-97.9), once there is such a list: three of three coaches looked for it there first.
import { DRIVERS, myPeople } from '../community/api/drivers'
import { useLive } from '../community/use'
import { Chip } from '../kit/controls'

export default function Mark() {
  const n = useLive(myPeople, [], DRIVERS).data?.length
  return n ? <Chip icon="users" href="#/drivers">My drivers, {n}</Chip> : null
}
