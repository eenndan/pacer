// The studio in its address (WEB-212, WEB-253): every choice that changes what is seen, so that a link opens exactly this view.
import { to } from '../social/routes'
import { WHOLE, held } from './axis'
import { type Studio, rowsOf } from './store'
import type { MapShows, View } from './types'

const VIEWS: readonly View[] = ['side', 'stack', 'wipe', 'ghost', 'pip'], SHOWS: readonly MapShows[] = ['quicker', 'gain', 'speed', 'lines'], RATES = [0.25, 0.5]

export function hrefOf(st: Studio): string {
  const { s } = st, p = new URLSearchParams(), part = st.partName(), usual = s.slots.findIndex((x, i) => i > 0 && x.post.mine)
  if (part) p.set('p', part)
  if (st.at > 0.0005 && !st.held) p.set('at', st.at.toFixed(4))
  if (s.focus > 0 && s.focus !== (usual > 0 ? usual : 1)) p.set('f', String(s.focus))
  if (!part && s.window !== WHOLE && s.window[1] - s.window[0] < 0.999) p.set('w', s.window.map((x) => x.toFixed(3)).join('-'))
  if (s.sync === 'moment') p.set('sync', 'moment')
  if (RATES.includes(s.rate)) p.set('r', String(s.rate))
  if (!s.loop && !s.race) p.set('loop', '0')
  if (s.race) p.set('race', '1')
  if (s.view) p.set('v', s.view)
  if (st.chose) p.set('by', s.by)
  if (s.shows) p.set('m', s.shows)
  if (s.axis === 's') p.set('x', 's')
  if (st.of) p.set('of', st.of)
  p.set('ch', s.channels.join('.'))
  return `${to.compare(...s.slots.map((x) => x.key))}?${p}`
}

/** What an address says of the view, on laps that are on the table. The reader's own rows and axis are not written over by it. */
export function restore(st: Studio, p: URLSearchParams): void {
  const at = Number(p.get('at')), m = st.s.slots[0]!.post.trace.lengthM, w = p.get('w')?.split('-').map(Number), ch = rowsOf(p.get('ch')?.split('.') ?? []), part = p.get('p'), r = Number(p.get('r'))
  const view = VIEWS.find((v) => v === p.get('v')), race = p.get('race') === '1' && st.s.slots.length > 1
  const span = !part && w?.length === 2 && w.every(Number.isFinite) ? held([w[0]!, w[1]!]) : null
  st.set({ sync: race || p.get('sync') === 'moment' ? 'moment' : 'place', race, loop: !race && p.get('loop') !== '0', shows: SHOWS.find((v) => v === p.get('m')) ?? null, ...(span ? { window: span, stretch: span } : {}),
    ...(ch.length ? { channels: ch } : {}), ...(p.has('ch') ? { axis: p.get('x') === 's' ? 's' as const : 'm' as const } : {}), ...(RATES.includes(r) ? { rate: r } : {}), ...(view ? { view } : {}) })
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
