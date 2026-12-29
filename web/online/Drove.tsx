// The day a lap was driven (SRV-64), offered where it was another than today: a lap counts in the day it was posted unless its driver switches this on, as a date tells more than a lap does. The
// server gives the date to nobody else; whoever drove there that day finds the lap in it.
import { LANG } from '../src/kit/lang'
import { Icon } from '../src/kit/Icon'
import type { Lap, Session } from '../src/contracts'
import { isoOf, starts } from '../src/days/when'

const KEPT = 'pacer.online.drove'
/** As it was left the last time: off before that. */
export const said = (): boolean => { try { return localStorage.getItem(KEPT) === '1' } catch { return false } }
/** 'YYYY-MM-DD' by this device's calendar, from the satellites' clock; null: not known, today, still to come, or longer ago than any day is told of. */
export function dayOf(s: Session, lap: Lap): string | null {
  const wall = s.stats?.report?.wall ?? (s.raw as { gpsMs?: Float64Array }).gpsMs?.find((v) => v > 0) ?? 0, on = wall > 0 ? isoOf(wall + 1000 * (lap.startT - (s.t[0] ?? 0))) : null
  return on && on >= isoOf(starts()[0]! + 432e5) && on < isoOf(Date.now()) ? on : null
}
export const dayText = (iso: string): string => new Intl.DateTimeFormat(LANG, { weekday: 'short', day: 'numeric', month: 'short', ...(iso.slice(0, 4) === String(new Date().getFullYear()) ? {} : { year: 'numeric' }) }).format(new Date(`${iso}T12:00:00`))
export function Drove(props: { day: string; on: boolean; set: (on: boolean) => void }) {
  const flip = (): void => { props.set(!props.on); try { localStorage.setItem(KEPT, props.on ? '0' : '1') } catch { /* asked again next time */ } }
  return (
    <>
      <button type="button" class="mk-row" role="switch" aria-checked={props.on} aria-describedby="mk-drove" onClick={flip}><Icon name="calendar-blank" size={20} /><span>Count it on {dayText(props.day)}</span><i class="mk-switch" /></button>
      <p id="mk-drove" class="k-meta mk-drove">{props.on ? 'The day you drove it. Who drove there too can learn the day from it, never the time.' : 'The day you drove it. As it is, it counts on the day you post it.'}</p>
    </>
  )
}
