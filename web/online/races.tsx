// The days of a club on its page, for who is in it (raceList.tsx, SRV-98): asked for with what draws them.
import type { ComponentProps } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { Later } from '../src/social/ui'
import type ClubDays from './raceList'

const load = () => import('./raceList')
export function Races(props: ComponentProps<typeof ClubDays>) {
  // A part that does not load takes nothing along that is there: what is asked about the next day.
  const [lost, lose] = useState(false)
  useEffect(() => { load().catch(() => { lose(true); props.there?.() }) }, [])
  return <>{lost ? props.next?.(() => undefined) : null}<Later load={load} with={props} quiet /></>
}
const one = () => import('./raceOf')
/** The race of a day at the track, on that day's page. */
export const RaceOf = (props: { club: string; from: string; to: string; mine?: boolean }) => <Later load={one} with={props} quiet />
/** Who of the club got quicker this year, under its ranking (climbed.tsx). */
const up = () => import('./climbed')
export const Climbed = (props: ComponentProps<typeof import('./climbed').default>) => <Later load={up} with={props} quiet />
