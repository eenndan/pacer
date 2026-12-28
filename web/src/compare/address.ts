// The studio in its address (WEB-212, WEB-253): every choice that changes what is seen, so that a link opens exactly this view.
import { to } from '../social/routes'
import { WHOLE, held } from './axis'
import { type Studio, rowsOf, usualRows } from './store'
import type { MapShows, Tab, View } from './types'

const VIEWS: readonly View[] = ['side', 'stack', 'wipe', 'ghost', 'pip'], SHOWS: readonly MapShows[] = ['quicker', 'gain', 'speed', 'lines'], RATES = [0.25, 0.5], TABS: readonly Tab[] = ['losses', 'map', 'charts', 'corners']

/** How the table is looked at, but for the charts' rows. */
function looks(st: Studio, on = (f: number): number => f): [string, string][] {
  const { s } = st
  return [...(st.partName() || s.window === WHOLE || s.window[1] - s.window[0] >= 0.999 ? [] : [['w', s.window.map((x) => on(x).toFixed(3)).join('-')]]), ...(s.sync === 'moment' ? [['sync', 'moment']] : []), ...(RATES.includes(s.rate) ? [['r', String(s.rate)]] : []), ...(!s.loop && !s.race ? [['loop', '0']] : []),
    ...(s.race ? [['race', '1']] : []), ...(s.tab && s.tab !== 'losses' ? [['t', s.tab]] : []), ...(s.view ? [['v', s.view]] : []), ...(s.shows ? [['m', s.shows]] : []), ...(s.axis === 's' ? [['x', 's']] : [])] as [string, string][]
}
/** The same as it goes along with what is sent or posted (community/types.ts `Stood`): the rows only where they are not those a page of this width begins with, or everybody's would be set. '': as a page opens. */
export const lookOf = (st: Studio): string => new URLSearchParams([...looks(st, (f) => st.onFirst(f)), ...(st.s.channels.join() === usualRows().join() && st.s.axis !== 's' ? [] : [['ch', st.s.channels.join('.')]])]).toString()

export function hrefOf(st: Studio): string {
  const { s } = st, p = new URLSearchParams(), part = st.partName(), usual = s.slots.findIndex((x, i) => i > 0 && x.post.mine)
  if (part) p.set('p', part)
  if (st.at > 0.0005 && !st.held) p.set('at', st.at.toFixed(5))
  if (s.focus > 0 && s.focus !== (usual > 0 ? usual : 1)) p.set('f', String(s.focus))
  for (const [k, v] of looks(st)) p.set(k, v)
  if (st.chose) p.set('by', s.by)
  if (st.of) p.set('of', st.of)
  if (st.turned) p.set('on', st.base)
  p.set('ch', s.channels.join('.'))
  return `${to.compare(...s.slots.map((x) => x.key))}?${p}`
}

/** What an address says of the view, on laps that are on the table. The reader's own rows and axis are not written over by it. */
export function restore(st: Studio, p: URLSearchParams): void {
  const at = Number(p.get('at')), m = st.lengthM, w = p.get('w')?.split('-').map(Number), ch = rowsOf(p.get('ch')?.split('.') ?? []), part = p.get('p'), r = Number(p.get('r'))
  const view = VIEWS.find((v) => v === p.get('v')), tab = TABS.find((v) => v === p.get('t')), race = p.get('race') === '1' && st.s.slots.length > 1
  const place = at > 1 ? at / m : at, asked = !part && w?.length === 2 && w.every(Number.isFinite) ? held([w[0]!, w[1]!]) : null, span = asked && (!(at > 0) || (place >= asked[0] && place <= asked[1])) ? asked : null   // a place outside the stretch was asked for later
  st.set({ sync: race || p.get('sync') === 'moment' ? 'moment' : 'place', race, loop: !race && p.get('loop') !== '0', shows: SHOWS.find((v) => v === p.get('m')) ?? null, ...(span ? { window: span, stretch: span } : !part && st.s.part === null && st.s.window !== WHOLE ? { window: WHOLE, stretch: WHOLE } : {}),
    ...(ch.length ? { channels: ch } : {}), ...(p.has('ch') ? { axis: p.get('x') === 's' ? 's' as const : 'm' as const } : {}), rate: RATES.includes(r) ? r : 1, tab: tab ?? null, ...(view ? { view } : {}) })
  const by = p.get('by')
  if (by === 'lap' || by === 'usual') { st.chose = true; st.set({ by }) }
  if (at > 0) { if (st.engine) st.seek(at > 1 ? at / m : at); else st.moveTo(at > 1 ? at / m : at) }
  // Once more when the stretch of that corner is there, whose own begin comes first; not where a hand has been since.
  st.stay = at > 0 && (part || p.has('to')) ? (at > 1 ? at / m : at) : null
  // A message says a corner by its metres: it is that corner that opens, not the whole lap at the place where it begins (SRV-95).
  const to_ = Number(p.get('to')), from = p.has('from') ? Number(p.get('from')) : at
  if (!part && (at > 1 || (p.has('at') && at === 0)) && to_ > from) st.want(`${from}-${to_}`)
}
/** Can another person open it: laps of this browser are nowhere else. */
export const canLink = (st: Studio): boolean => st.s.slots.length > 0 && st.s.slots.every((x) => !x.local && !x.post.source)
