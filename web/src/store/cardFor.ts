// Which card a recording's corners go onto (SRV-104.51): for whoever has the recording open or reads it, and by itself, as card.ts is in the first steps of many pages.
import { DETECT_RADIUS_M, equirectMetres } from '../analysis/track'
import { allCards, cardId, named, type Card, type Of } from './card'

/** What a track is called that nobody has named. */
const NONE = /^my track( \d+)?$/i
type Fixes = { lat: ArrayLike<number>; lon: ArrayLike<number> }
/** The fix nearest to the middle of it. */
function homeOf({ lat, lon }: Fixes): [number, number] | null {
  const m = lat.length >> 1, is = (k: number) => Number.isFinite(lat[k]) && Number.isFinite(lon[k])
  for (let d = 0; d <= m; d++) for (const k of [m + d, m - d]) if (is(k)) return [Math.round(lat[k]! * 1e3) / 1e3, Math.round(lon[k]! * 1e3) / 1e3]
  return null
}
/** Whether a recording was driven where that track lies. */
export const liesAt = (c: Pick<Card, 'home'>, raw: Fixes): boolean => { const h = homeOf(raw); return !!c.home && !!h && equirectMetres(...c.home, ...h) < DETECT_RADIUS_M }
/** The card of a track: by its id, where a lap of it was shared, by its name, and of one without a name by where it lies: two of those had one card, and with it three corners between them. `raw`: the recording, where one is at hand. */
export const cardFor = async (by: string, name: string, demo: boolean, raw: Fixes | null, trackId?: string): Promise<{ of: Of; had?: Card }> => among(await allCards(by), by, name, demo, raw, trackId)
export function among(cards: readonly Card[], by: string, name: string, demo: boolean, raw: Fixes | null, trackId = ''): { of: Of; had?: Card } {
  const all = cards.filter((c) => c.id.startsWith('demo|') === demo), is = (n: string) => all.find((c) => c.name.trim().toLowerCase() === n.trim().toLowerCase()), none = !demo && NONE.test(name), home = none && raw ? homeOf(raw) : null
  // One of before knows no place: the first that asks has it. Shared under "My track", a track's card is still where it lies.
  const near = home ? all.filter((c) => NONE.test(c.name)) : [], one = is(name)
  const had = (trackId && all.find((c) => c.trackId === trackId)) || (home ? near.find((c) => liesAt(c, raw!)) ?? near.find((c) => !c.home && (!c.trackId || c.trackId === trackId)) : none && one?.home && one.trackId !== trackId ? undefined : one)
  let free = name
  for (let i = 2; none && !had && is(free); i++) free = `My track ${i}`
  const more = { ...(home && !had?.home ? { home } : {}), ...(trackId ? { trackId } : {}) }
  return had ? { of: { ...named(had), ...more }, had } : { of: { id: cardId(by, free, demo), by, name: free, ...more } }
}
