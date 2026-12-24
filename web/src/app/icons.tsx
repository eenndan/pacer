// WEB-209: the analysis page's own icons, drawn on a 24 px grid in one line weight. `lineIcon` is the same as text, for the parts of
// the player that are plain DOM.
const PATHS = {
  compare: 'M8 4 4 8l4 4M4 8h13M16 12l4 4-4 4M20 16H7',
  swap: 'M7 4v15M3.500 15.500 7 19l3.500-3.500M17 20V5M13.500 8.500 17 5l3.500 3.500',
  share: 'M12 15V4M8 7.5 12 3.5l4 4M5 12v6.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V12',
  export: 'M12 4v11M8 11.5l4 4 4-4M5 19.5h14',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 20 20',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4ZM9 19.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4Z',
  open: 'M3.5 18V6.5A1.5 1.5 0 0 1 5 5h4l2 2.5h8A1.5 1.5 0 0 1 20.5 9v9a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18ZM12 11v5M9.5 13.5h5',
  max: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  min: 'M20 10h-6V4M14 10l6-6M4 14h6v6M10 14l-6 6',
  race: 'M5 21V4M5 4.5h12.5l-2.5 4 2.5 4H5',
  next: 'M5 6l6 6-6 6M12 6l6 6-6 6',
  close: 'M6 6l12 12M18 6 6 18',
  info: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 11v5M12 8v.01',
  weather: 'M7 18.5a4 4 0 1 1 .6-7.95A5.5 5.5 0 0 1 18 12.2a3.2 3.2 0 0 1-.5 6.300Z',
  back: 'M15 5l-7 7 7 7',
  fwd: 'M9 5l7 7-7 7',
  frameBack: 'M17 6l-8 6 8 6ZM6 6v12',
  frameFwd: 'M7 6l8 6-8 6ZM18 6v12',
  loop: 'M17 3l3 3-3 3M20 6H8a4 4 0 0 0-4 4v1M7 21l-3-3 3-3M4 18h12a4 4 0 0 0 4-4v-1',
  mark: 'M7 4h10v16l-5-4-5 4Z',
  dial: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 3.5v17M3.5 12h17M14.5 9.5v.01',
  readout: 'M4 17a8 8 0 1 1 16 0M12 17l4-6',
  whole: 'M4 5v14M20 5v14M8 12h8M10.5 9 7.800 12l2.700 3M13.5 9l2.700 3-2.700 3',
  check: 'M5 12.5l4.5 4.5L19 7.5',
} as const
export type IconName = keyof typeof PATHS
export const Icon = ({ n }: { n: IconName }) => (
  <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[n]} /></svg>
)
export const lineIcon = (n: IconName): string => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[n]}" /></svg>`
