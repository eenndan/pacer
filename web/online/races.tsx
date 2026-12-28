// The days of a club on its page, for who is in it (raceList.tsx, SRV-98): asked for with what draws them.
import type { ComponentProps } from 'preact'
import { Later } from '../src/social/ui'
import type ClubDays from './raceList'

const load = () => import('./raceList')
/** Its head and one line, which who runs the club always has there: what stands under it stays where it is (SRV-101). */
export const Races = (props: ComponentProps<typeof ClubDays>) => <Later load={load} with={props} quiet={!props.club.mine} hold={props.club.mine ? <div style={{ height: '84px' }} aria-hidden="true" /> : undefined} />
const one = () => import('./raceOf')
/** The race of a day at the track, on that day's page. */
export const RaceOf = (props: { club: string; from: string; to: string }) => <Later load={one} with={props} quiet />
