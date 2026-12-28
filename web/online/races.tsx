// The race days of a club on its page (raceList.tsx, SRV-98): asked for by who is in it alone, with what draws them.
import type { ClubTop } from '../src/social/contracts'
import { Later } from '../src/social/ui'

const load = () => import('./raceList')
/** Its head and one line, which who runs the club always has there: what stands under it stays where it is (SRV-101). */
export const Races = (props: { club: ClubTop; me: string }) => <Later load={load} with={props} quiet={!props.club.mine} hold={props.club.mine ? <div style={{ height: "84px" }} aria-hidden="true" /> : undefined} />
