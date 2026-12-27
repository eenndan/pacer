// The way to a day from where one is (SRV-49): one quiet line on Home, on a lap, at a track, and under a lap just posted. Of the reader's own days alone
// (docs/BACKEND-PLAN.md, "A day"): one they are in or asked to, or one found by laps they can see. Nobody is told that it was shown.
import { useEffect, useRef, useState } from 'preact/hooks'
import { DAYS, dayNear } from '../community/api/days'
import type { DayNear } from '../community/types'
import { useLive } from '../community/use'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { api } from '../social/api'
import { to } from '../social/routes'
import { useAsync } from '../social/ui'
import './line.css'
import { dayText, names } from './when'

export interface At { home?: boolean; lap?: string; track?: string; /** Under the lap that was just posted. */ posted?: boolean }
const midway = (s: string): string => (/^(Today|Yesterday)$/.test(s) ? s.toLowerCase() : `on ${s}`)

/** What it says, and under it. `me`: the reader's id. */
export function lineOf(d: DayNear, at: At, me: string): [string, string] {
  const others = d.people.filter((u) => u.id !== me).map((u) => u.name), n = d.drivers - (d.me === 'asked' ? 0 : 1), on = dayText(d.date)
  const who = n > 2 ? `${others[0]} and ${n - 1} others` : names(others.slice(0, n)), here = at.lap || at.track ? 'here' : `at ${d.track.name}`
  if (d.me === 'asked') return [`${d.by?.name ?? 'Somebody'} asks: were you there too?`, at.lap || at.track ? on : `${d.track.name}, ${midway(on).replace(/^on /, '')}`]
  if (d.fits) return [`Is it from your day here${who ? ` with ${who}` : ''}?`, `${on}. Put it in`]
  if (d.made) return [at.lap ? `In your day here${who ? ` with ${who}` : ''}` : `Your day ${here}`, at.lap ? on : `${on}, ${n > 1 ? `${n + 1} drivers` : who ? `with ${who}` : 'only you so far'}`]
  return [`${who} drove ${here} too`, on]
}

// Put aside on Home: this browser's to know, and nobody else's.
const KEY = 'pacer.day.aside'
const aside = (): string[] => { try { return (localStorage.getItem(KEY) ?? '').split(' ') } catch { return [] } }
/** Said under the lap that was just posted: Home does not say it again above it. */
let said = ''
const heard = new Set<() => void>()

export default function DayLine({ first, ...at }: At & { /** Asked for already. */ first?: DayNear | null }) {
  // What the page has asked already is not asked again beside it; from then on this asks for itself.
  const had = useRef(first), ask = async () => { const d = had.current; had.current = undefined; return { d: d !== undefined ? d : await dayNear(at.lap ? { lap: at.lap } : at.track ? { track: at.track } : {}) } }
  const is = useLive(ask, [at.lap, at.track], DAYS).data, got = is ? is.d : first, me = useAsync(() => api.me(), []).data?.id, [, draw] = useState(0), home = at.home
  useEffect(() => { if (!home) return; const on = () => draw((n) => n + 1); heard.add(on); return () => { heard.delete(on); said = '' } }, [])
  useEffect(() => { if (at.posted && got) { said = got.id; for (const f of [...heard]) f() } }, [got?.id])
  if (!got || !me || (home && (got.id === said || aside().includes(got.id)))) return null
  const [what, more] = lineOf(got, at, me), faces = got.people.filter((u) => u.id !== me)
  return (
    <div class={`dl ${home ? 'home' : ''}`}>
      <a href={to.day(got.id)}>
        {faces.length ? <span class="dl-faces">{faces.slice(0, 3).map((u) => <Avatar key={u.id} user={u} size={32} />)}</span> : <Icon name="flag-checkered" size={22} />}
        <span><b>{what}</b><span class="k-meta">{more}</span></span><Icon name="caret-right" size={16} />
      </a>
      {home ? <button type="button" class="k-icon-btn" aria-label="Put aside" title="Put aside" onClick={() => { try { localStorage.setItem(KEY, [got.id, ...aside()].slice(0, 20).join(' ')) } catch { /* no storage: until the page is left */ } draw((n) => n + 1) }}><Icon name="x" size={18} /></button> : null}
    </div>
  )
}
