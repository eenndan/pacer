// On a driver's page, behind the dots: on or off one's own list (SRV-97.9). Its owner alone is told, here.
import { DRIVERS, keepDriver, myPeople } from '../community/api/drivers'
import { useLive } from '../community/use'
import { Icon } from '../kit/Icon'
import { SheetRow } from '../kit/Sheet'
import { toast } from '../kit/toast'
import type { User } from '../social/contracts'
import { lineOf } from '../social/ui'

export default function Put({ user, close }: { user: User; close: () => void }) {
  const all = useLive(myPeople, [], DRIVERS).data, on = !!all?.some((d) => d.id === user.id)
  const go = () => { close(); keepDriver(user.handle, !on).then(() => toast(on ? `${user.name} is off your list` : `${user.name} is on your list`, on ? {} : { action: { label: 'My drivers', run: () => { location.hash = '#/drivers' } } }), (e) => toast(lineOf(e), { bad: true })) }
  return all ? <SheetRow icon={<Icon name="users" />} title={on ? 'Take off my drivers' : 'Add to my drivers'} line="A list for coaches and parents. Only you see it" onClick={go} /> : null
}
