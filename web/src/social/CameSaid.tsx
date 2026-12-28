// How far somebody came here, in two lines (came.ts); the same in Progress, on the coach's list and beside a review.
import type { ComponentChildren } from 'preact'
import { lastSaid, sinceSaid, type Way } from './came'

export function CameSaid({ way, children }: { way: Way; children?: ComponentChildren }) {
  const { says, moved } = sinceSaid(way), last = lastSaid(way)
  return <><p class={moved ? 'cm-since moved' : 'cm-since'}>{says}{children}</p>{last ? <p class="cm-last">{last}</p> : null}</>
}
