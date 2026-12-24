import type { Face } from '../kit/Avatar'
import { HELMET_H, HELMET_W, SHELL, SHINE, stripeOf, VENTS, VISOR } from './helmetPaths'
/** In the colour of its side; `left`: looks left. Decoration: the name stands beside it. */
export function Helmet(props: { user: Face; side: 0 | 1; left?: boolean; class?: string }) {
  return (
    <svg class={`du-helmet s${props.side} ${props.left ? 'left' : ''} ${props.class ?? ''}`} viewBox={`0 0 ${HELMET_W} ${HELMET_H}`} aria-hidden="true">
      <path class="shell" d={SHELL} /><path class="stripe" d={stripeOf(props.user.avatarSeed)} /><path class="shade" d="M12 62C14 86 24 101 41 101h56c6 0 10-3 12-9l1-4C70 96 30 92 12 62Z" />
      <path class="visor" d={VISOR} /><path class="shine" d={SHINE} /><path class="vents" d={VENTS} /><circle class="pivot" cx="57" cy="64" r="4.500" />
    </svg>
  )
}
