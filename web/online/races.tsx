// The race days of a club on its page (raceList.tsx, SRV-98): asked for by who is in it alone, with what draws them.
import type { ClubTop } from '../src/social/contracts'
import { Later } from '../src/social/ui'

const load = () => import('./raceList')
export const Races = (props: { club: ClubTop; me: string }) => <Later load={load} with={props} quiet />
