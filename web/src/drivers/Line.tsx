// The way to one's own drivers from the list of conversations (SRV-97.9), once there is such a list: two of three coaches looked for it there after their own page.
import { DRIVERS, myPeople } from '../community/api/drivers'
import { useLive } from '../community/use'
import { Icon } from '../kit/Icon'
import '../clubs/sign.css'

export default function DriversLine() {
  const all = useLive(myPeople, [], DRIVERS).data
  return all?.length ? <a class="ms-row" href="#/drivers"><span class="cb-sign" aria-hidden="true"><Icon name="users" size={26} /></span><span class="ms-what"><b>My drivers</b><span class="ms-last"><span>{all.map((d) => d.name.split(' ')[0]).join(', ')} · only you see this list</span></span></span></a> : null
}
