import type { ComponentChildren } from 'preact'
import { Avatar } from '../../kit/Avatar'
import type { User } from '../../social/contracts'
import { to } from '../../social/routes'
import { day } from '../../social/ui'
import './feed.css'

export const ago = (at: number, now = Date.now()): string => {
  const m = Math.max(0, Math.round((now - at) / 60_000))
  return m < 1 ? 'now' : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : m < 10080 ? `${Math.floor(m / 1440)} d` : `${Math.floor(m / 10080)} w`
}
/** Who, what kind of thing, when. */
export const Head = (props: { user: User; at: number; what: string; sample?: boolean; children?: ComponentChildren }) => (
  <header class="ci-head">
    <a href={to.user(props.user.handle)} tabIndex={-1} aria-hidden="true"><Avatar user={props.user} /></a>
    <span class="ci-who"><a href={to.user(props.user.handle)}><b>{props.user.name}</b></a><span class="k-meta">{props.what} · <time dateTime={new Date(props.at).toISOString()} title={day(props.at)}>{ago(props.at)}</time>{props.sample ? ' · Sample' : ''}</span></span>
    {props.children}
  </header>
)
