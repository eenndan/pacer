// Which card a recording's corners go onto (SRV-104.51): for whoever has the recording open or reads it, and by itself, as card.ts is in the first steps of many pages.
import { DETECT_RADIUS_M, equirectMetres } from '../analysis/track'
import { allCards, cardId, named, type Card, type Of } from './card'

/** What a track is called that nobody has named. */
const NONE = /^my track( \d+)?$/i
type Fixes = { lat: ArrayLike<number>; lon: ArrayLike<number> }
const homeOf = ({ lat, lon }: Fixes): [number, number] | null => { const k = lat.length >> 1; return Number.isFinite(lat[k]) && Number.isFinite(lon[k]) ? [Math.round(lat[k]! * 1e3) / 1e3, Math.round(lon[k]! * 1e3) / 1e3] : null }
/** Whether a recording was driven where that track lies. */
export const liesAt = (c: Pick<Card, 'home'>, raw: Fixes): boolean => { const h = homeOf(raw); return !!c.home && !!h && equirectMetres(...c.home, ...h) < DETECT_RADIUS_M }
/** The card of a recording's track: by its name, and of a track without one by where it lies. Two of those had one card, and with it three corners between them. */
export async function cardFor(by: string, name: string, demo: boolean, raw: Fixes): Promise<{ of: Of; had?: Card }> {
  const all = (await allCards(by)).filter((c) => c.id.startsWith('demo|') === demo), is = (n: string) => all.find((c) => c.name.trim().toLowerCase() === n.trim().toLowerCase())
  const home = !demo && NONE.test(name) ? homeOf(raw) : null
  if (!home) { const had = is(name); return { of: had ? named(had) : { id: cardId(by, name, demo), by, name }, ...(had ? { had } : {}) } }
  const near = all.filter((c) => NONE.test(c.name) && !c.trackId), had = near.find((c) => liesAt(c, raw)) ?? near.find((c) => !c.home)   // one of before knows no place: the first that asks has it
  let i = 1
  while (!had && is(i > 1 ? `My track ${i}` : 'My track')) i++
  const free = i > 1 ? `My track ${i}` : 'My track'
  return { of: had ? { ...named(had), home: had.home ?? home } : { id: cardId(by, free), by, name: free, home }, ...(had ? { had } : {}) }
}
