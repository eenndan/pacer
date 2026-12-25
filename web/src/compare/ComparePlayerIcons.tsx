// The player's signs (WEB-206): the kit's own wherever it has one, and here, on a 24 grid, the ones it has not got: the views and the pens.
import { ICONS } from '../kit/icons'

const K = {
  play: 'play', pause: 'pause', back: 'skip-back', on: 'skip-forward', off: 'speaker-slash', sound: 'speaker-high', full: 'arrows-out', small: 'arrows-in',
  plus: 'plus', more: 'dots-three', x: 'x', check: 'check', swap: 'swap', undo: 'arrow-counter-clockwise', bin: 'trash', draw: 'pencil-simple', camera: 'camera', options: 'sliders-horizontal', place: 'map-pin', race: 'flag-checkered', left: 'caret-left', right: 'caret-right', up: 'caret-up', down: 'caret-down',
} as const
const FILLED = new Set<string>(['play', 'pause'])
const L = {
  loop: 'M4 11V9.5a3 3 0 0 1 3-3h12M16 3.5l3 3-3 3M20 13v1.5a3 3 0 0 1-3 3H5M8 20.5l-3-3 3-3',
  minus: 'M6 12h12',
  turn: 'M12 4v16M5 8l-1.5 4L5 16M19 8l1.5 4L19 16',
  points: 'M7 4v6M4 7h6M17 14v6M14 17h6M9.5 9.5l5 5',
  lineup: 'M4 5h12v10H4zM8 9h12v10H8zM12 11v6M9 14h6',
  ccw: 'M5 5v4.5h4.5M5.6 9.5a7.5 7.5 0 1 1-.8 5',
  cw: 'M19 5v4.5h-4.5M18.4 9.5a7.5 7.5 0 1 0 .8 5',
  even: 'M4 9h16M4 15h16',
  pen: 'M4 15c2-8 5-9 6-6s-2 8 1 8 4-9 9-9',
  arrow: 'M5 19L18.5 5.5M9.5 5.5h9v9',
  line: 'M5 19L19 5',
  circle: 'M12 5c4.7 0 8.5 3.1 8.5 7s-3.8 7-8.5 7-8.5-3.1-8.5-7 3.8-7 8.5-7z',
  text: 'M5.5 7.5V5.5h13v2M12 5.5v13M9.5 18.5h5',
  side: 'M4.5 6h6v12h-6zM13.5 6h6v12h-6z',
  /** Each at a place of its own. */ own: 'M4 4.5h7v9H4zM13 10.5h7v9h-7z',
  /** Two rings, one through the other: not the link that is copied (WEB-334). */ both: 'M9 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM15 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z',
  stack: 'M5 4.5h14v6H5zM5 13.5h14v6H5z',
  wipe: 'M4 6h16v12H4zM12 3v18',
  ghost: 'M4 5h11v10H4zM9 9h11v10H9z',
  pip: 'M4 5h16v14H4zM12.5 12.5h5v4h-5z',
} as const
export type Sign = keyof typeof K | keyof typeof L
export function Ico(props: { is: Sign }) {
  const own = (L as Record<string, string>)[props.is]
  if (own) return <svg class="cmp-i" viewBox="0 0 24 24" aria-hidden="true"><path d={own} /></svg>
  const [line, solid] = ICONS[K[props.is as keyof typeof K]] as readonly [string, string?]
  return <svg class="cmp-i" viewBox="0 0 256 256" aria-hidden="true" data-solid><path d={FILLED.has(props.is) ? solid ?? line : line} /></svg>
}
