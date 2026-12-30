// The card for the next session (WEB-282): the one to three corners a driver works on at a track, one list whether they were picked in a comparison (whose
// lap, and the driver's own words, go with them) or in the analysis app (store/focus.ts, whose list this is). In the community's store, so the backup and
// "Delete everything I shared" have them. Laps by their keys, no copies. The demo's card is held here and dies with the page.
import type { Item } from '../analysis/focus'
import { MAX_ITEMS } from '../analysis/focusMax'
import { collection, touch } from '../community/store'
import { change, getAll } from './db'

export interface Pair { /** The other driver's lap, and mine: compare/store.ts `Slot.key`. */ vs: string; own: string; /** The apex, as a fraction of either lap. */ apex: number; here: number }
export interface Corner {
  id: string; n: number; left: boolean
  /** When it was picked: only what was driven later is held against it. */
  at: number
  /** The app's own suggestion of a first opening: it makes room for a corner that is picked. */
  auto?: true
  words?: string; /** They are of whoever sent the comparison, not the driver's own. */ theirs?: true; pair?: Pair
  /** The apex on my lap, of one put here with no other lap beside it (social/ownNote.ts). */
  spot?: number
  /** What to try there, as it was measured when the corner was picked (compare/toTry.ts): the card has it where there is no line, at the track. */
  tip?: string
  /** What it measured over the laps of one recording (analysis/focus.ts). */
  base?: Item
}
export interface Card { id: string; by: string; at: number; name: string; trackId?: string; /** Where a track that nobody named lies, to some 100 m: each has a card of its own (SRV-104.51). */ home?: [lat: number, lon: number]; corners: Corner[] }
export const CARDS = 'session-cards', WORDS = 280
/** Cut between two words, and it says that it is. */
export const short = (words: string): string => (words.length > WORDS ? `${words.slice(0, WORDS - 1).replace(/\s+\S*$/, '')}…` : words)
export const FULL = 'Three is the most: take one off your next session first'

const cards = collection<Card>('session-cards'), DEMO = 'demo|', held = new Map<string, Card>()
/** `by`: the reader. A track is known here by its name, as a recording knows it. */
export const cardId = (by: string, name: string, demo = false): string => `${demo ? DEMO : ''}${by}|${name.trim().toLowerCase().slice(0, 150)}`
export const newCorner = (c: Omit<Corner, 'id' | 'at'>): Corner => ({ id: crypto.randomUUID(), at: Date.now(), ...c })

/** Whether a corner without figures of its own lies in a stretch of the lap. */
export const within = (c: Corner, i: { enter: number; exit: number }): boolean => { const at = c.pair?.here ?? c.spot; return at !== undefined && at >= i.enter && at <= i.exit }
/** What an older build kept of the corners in focus (`focus:<track>` in `social`), and what a backup of one brings back: into the free places of the track's card. */
interface Old { id: string; track: string; items: Item[] }
export const settle = async (): Promise<void> => {
  if (typeof indexedDB === 'undefined') return   // the reference server, in Node
  for (const o of await getAll<Old>('social', IDBKeyRange.bound('focus:', 'focus;', false, true)).catch(() => [])) {
    try {
      await cards.change(cardId('me', o.track), (was) => {
        const has = was?.corners ?? [], fresh = o.items.filter((i) => !has.some((c) => (c.base ? c.base.enter < i.exit && i.enter < c.base.exit : within(c, i))))
        const corners = [...has, ...fresh.map((i) => newCorner({ n: i.cid, left: i.direction > 0, base: i }))].slice(0, Math.max(MAX_ITEMS, has.length))
        return corners.length ? { ...(was ?? { id: cardId('me', o.track), by: 'me', name: o.track }), at: was?.at ?? Date.now(), corners } : undefined
      })
      await change(['social'], [['social', o.id]], (now?: Old) => (now && JSON.stringify(now) === JSON.stringify(o) ? [{ store: 'social', del: o.id }] : []))
    } catch (e) { console.warn('[card] the corners in focus were not taken over:', e) }
  }
}
export async function card(id: string): Promise<Card | undefined> {
  if (id.startsWith(DEMO)) return held.get(id)
  await settle()
  return cards.get(id)
}
/** The reader's, the last changed first. */
export async function allCards(by: string): Promise<Card[]> {
  await settle()
  return [...held.values(), ...(await cards.list())].filter((c) => c.by === by && c.corners.length).sort((a, b) => b.at - a.at)
}
export type Of = Pick<Card, 'id' | 'by' | 'name' | 'trackId' | 'home'>
/** In one step with the reading of it. `f` answers with the corners there are to be, null for no change; what it throws undoes it. */
export async function edit(of: Of, f: (was: Corner[]) => Corner[] | null): Promise<void> {
  const to = (was: Card | undefined): Card | undefined => {
    const corners = f(was?.corners ?? [])
    return !corners || JSON.stringify(corners) === JSON.stringify(was?.corners ?? []) ? was : corners.length ? { ...was, ...of, at: Date.now(), corners } : undefined
  }
  if (!of.id.startsWith(DEMO)) { await settle(); await cards.change(of.id, to); return }
  const is = to(held.get(of.id))
  if (is) held.set(of.id, is)
  else held.delete(of.id)
  touch(CARDS)
}
export const named = ({ corners: _, at: __, ...of }: Card): Of => of
export const drop = (c: Card, id: string): Promise<void> => edit(named(c), (was) => was.filter((x) => x.id !== id))
/** At its place among the others again. */
export const putBack = (c: Card, x: Corner): Promise<void> => edit(named(c), (was) => (was.length >= MAX_ITEMS || was.some((o) => o.id === x.id) ? null : [...was.slice(0, c.corners.indexOf(x)), x, ...was.slice(c.corners.indexOf(x))]))
export const write = (c: Card, id: string, words: string): Promise<void> => edit(named(c), (was) => was.map((x) => { const { words: _, theirs: __, auto, ...rest } = x; return x.id !== id ? x : { ...rest, ...(auto && !words.trim() ? { auto } : {}), ...(words.trim() ? { words: words.trim().slice(0, WORDS) } : {}) } }))
/** With a corner that was just picked (the driver's own words stay): over the same corner, else in a free place, else in that of a suggestion. Throws FULL. */
export function joined(was: Corner[], c: Corner, same: (x: Corner) => boolean): Corner[] {
  const old = was.find(same)
  if (old) return was.map((x) => { const { auto: _, tip, ...rest } = x; return x !== old ? x : { ...rest, ...(tip && !c.words ? { tip } : {}) /* over a coach's "5 m, not 10" stood what was measured the week before: "brake ~10 m later" */, ...c, ...(x.words && !x.theirs ? { words: x.words, theirs: undefined } : {}), id: old.id } })
  if (was.length < MAX_ITEMS) return [...was, c]
  const free = was.filter((x) => x.auto && !x.words).pop()
  if (!free) throw new Error(FULL)
  return was.map((x) => (x === free ? c : x))
}
