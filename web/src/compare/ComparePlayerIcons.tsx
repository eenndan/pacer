// The player's own signs, on a 24 grid (WEB-206): the ones the kit has not got (the five views), and its transport.
const D = {
  play: 'M8 5.2v13.6a.8.8 0 0 0 1.2.7l10.9-6.8a.8.8 0 0 0 0-1.4L9.2 4.5a.8.8 0 0 0-1.2.7z',
  pause: 'M7.5 4.5h2.4a.8.8 0 0 1 .8.8v13.4a.8.8 0 0 1-.8.8H7.5a.8.8 0 0 1-.8-.8V5.3a.8.8 0 0 1 .8-.8zM14.1 4.5h2.4a.8.8 0 0 1 .8.8v13.4a.8.8 0 0 1-.8.8h-2.4a.8.8 0 0 1-.8-.8V5.3a.8.8 0 0 1 .8-.8z',
} as const
const L = {
  back: 'M17 6.5v11L9 12zM6 6.5v11', on: 'M7 6.5v11l8-5.5zM18 6.5v11',
  loop: 'M4 11V9.5a3 3 0 0 1 3-3h12M16 3.5l3 3-3 3M20 13v1.5a3 3 0 0 1-3 3H5M8 20.5l-3-3 3-3',
  off: 'M4 9.5v5h3.5l4.5 4v-13l-4.5 4zM16 9.8l4.4 4.4M20.4 9.8L16 14.2', sound: 'M4 9.5v5h3.5l4.5 4v-13l-4.5 4zM15.5 9.2a4 4 0 0 1 0 5.6M18 6.7a7.5 7.5 0 0 1 0 10.6',
  full: 'M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15',
  small: 'M9 4v3.5A1.5 1.5 0 0 1 7.5 9H4M15 4v3.5A1.5 1.5 0 0 0 16.5 9H20M20 15h-3.5a1.5 1.5 0 0 0-1.5 1.5V20M9 20v-3.5A1.5 1.5 0 0 0 7.5 15H4',
  plus: 'M12 6v12M6 12h12', minus: 'M6 12h12', x: 'M6.5 6.5l11 11M17.5 6.5l-11 11', check: 'M5.5 12.5l4.3 4.3 8.7-9.3',
  swap: 'M4.5 8.5h14M15.5 5.5l3 3-3 3M19.5 15.5h-14M8.5 12.5l-3 3 3 3', turn: 'M12 4v16M5 8l-1.5 4L5 16M19 8l1.5 4L19 16',
  draw: 'M4.5 19.5l1-4.5L16.3 4.2a1.7 1.7 0 0 1 2.4 0l1.1 1.1a1.7 1.7 0 0 1 0 2.4L9 18.5zM14 6.5l3.5 3.5',
  pen: 'M4 15c2-8 5-9 6-6s-2 8 1 8 4-9 9-9', arrow: 'M5 19L18.5 5.5M9.5 5.5h9v9', line: 'M5 19L19 5', circle: 'M12 5c4.7 0 8.5 3.1 8.5 7s-3.8 7-8.5 7-8.5-3.1-8.5-7 3.8-7 8.5-7z', text: 'M5.5 7.5V5.5h13v2M12 5.5v13M9.5 18.5h5',
  undo: 'M8.5 5L4.5 9l4 4M5 9h9a5 5 0 0 1 0 10H9', bin: 'M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7',
  side: 'M4.5 6h6v12h-6zM13.5 6h6v12h-6z', stack: 'M5 4.5h14v6H5zM5 13.5h14v6H5z', wipe: 'M4 6h16v12H4zM12 3v18', ghost: 'M4 5h11v10H4zM9 9h11v10H9z', pip: 'M4 5h16v14H4zM12.5 12.5h5v4h-5z',
} as const
export type Sign = keyof typeof D | keyof typeof L
export function Ico(props: { is: Sign }) {
  const solid = props.is in D
  return <svg class="cmp-i" viewBox="0 0 24 24" aria-hidden="true" data-solid={solid || undefined}><path d={(D as Record<string, string>)[props.is] ?? (L as Record<string, string>)[props.is]} /></svg>
}
