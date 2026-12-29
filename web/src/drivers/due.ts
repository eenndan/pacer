// That somebody looks after drivers, and who of them has a new lap: for Home and for the page of a review that was just sent (SRV-97.33). Kept with this browser on the shelf of whoever is signed in, so that Home draws it at once and
// asks for it only now and then, and never for who has no list: that is known from the page of the list itself, or asked once a day.
import { myDrivers, myPeople } from '../community/api/drivers'
import { collection, type Kept } from '../community/store'
import type { MyDriver } from '../community/types'
import { dueOf } from './now'

/** `n`: so many on the list. */
interface Due extends Kept { at: number; n: number; due: { name: string; at: number; lap: string; id: string; key: string }[] }
export const DUE = '~drivers-due'
export const dues = collection<Due>('~drivers-due')
const REST = 5 * 6e4, DAY = 864e5
export const seenDue = (all: readonly MyDriver[]): void => {
  const now = Date.now(), due = dueOf(all, now).map((x) => ({ name: x.d.user.name.split(' ')[0]!, at: x.at, lap: x.lap!, id: x.d.user.id, key: x.key }))
  void dues.put({ id: 'due', at: now, n: all.length, due }).catch((e) => console.warn('[due]', e))
}
/** Asked again where it is time. `soon`: something was just said to one of them. */
export async function lookDue(soon = false): Promise<void> {
  const was = await dues.get('due'), old = Date.now() - (was?.at ?? 0)
  if (was?.n ? !soon && old < REST : old < DAY) return
  if (!was?.n && !(await myPeople()).length) return void (await dues.put({ id: 'due', at: Date.now(), n: 0, due: [] }))
  seenDue(await myDrivers())
}
