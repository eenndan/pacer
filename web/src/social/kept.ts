// Home's lists, kept outside the views (WEB-98): Back finds it, and its scroll, as it was left; a
// share, a delete or a rename starts it over; a like, a comment or a finished video changes one card in place.

import { toast } from '../kit/toast'
import { api } from './api'
import type { FeedPage, LapPost, UserProfile } from './contracts'
import type { Beside } from '../community/cards/home'
import { onGone, standing, type Gone, type Where } from './gone'

export interface Kept {
  items: LapPost[]
  next: string | null
  done: boolean
  /** The page's scroll, and where in the page the list began. */
  y: number
  top: number
  /** The cards' heights as measured at the list's width `w`; `est` for one not seen yet (FeedList.tsx). */
  h: Map<string, number>
  est: number
  w: number
  /** Which refresh the cards are of. */
  gen: number
  /** The card a link was followed from: Back gives it the focus again. */
  left: string | null
  /** What is no lap (WEB-213): analyses and duels by their time, and what stands every few laps. Null: not asked for yet. */
  beside: { others: Beside[]; between: Beside[]; more?: (until: number) => Promise<Beside[] | null> } | null
  /** What came after this is new to the reader (visit.ts). */
  since?: number | null
}
const nothing = (): Kept => ({ items: [], next: null, done: false, y: 0, top: 0, h: new Map(), est: 700, w: 0, gen: 0, left: null, beside: null })

/** By address: whose laps, and the filters they are narrowed to. The last few looked at are kept. */
const home = new Map<string, Kept>()
const KEEP = 6
export function homeList(address: string): Kept {
  const had = home.get(address), k = had?.items.length ? had : nothing()   // an empty one has nothing to come back to: whoever has posted since is seen
  home.delete(address)
  home.set(address, k)
  if (home.size > KEEP) home.delete(home.keys().next().value!)
  return k
}
/** What stands beside the laps on Home (the records), as last answered: shown at once while it is asked for again. */
export const beside = new Map<string, unknown>()
/** The laps the Watch page goes through (WEB-118): those of the list it was opened from, and how to ask for more of them.
 *  `home`: that list's address, one step back in the history; null: the page was opened by its own address. */
export interface Watching { items: LapPost[]; next: string | null; done: boolean; load: (cursor: string | null) => Promise<FeedPage>; home: string | null }
let watched: Watching | null = null
export const watching = (): Watching | null => watched
export const keepWatching = (w: Watching): void => void (watched = w)
export const refreshFeed = (): void => { home.clear(); beside.clear(); watched = null; early.clear(); seenLap = null }
let asked: Promise<unknown> = Promise.resolve()
/** Follows someone, or no longer. The lists that change start over; one opened before the answer waits for it (WEB-165). That it is done is said, with the way back: the button
 *  it was goes from most places (SRV-82). `undone`: the way back was taken. */
export function follow(handle: string, on: boolean, undone?: (p: UserProfile) => void): Promise<UserProfile> {
  for (const a of [...home.keys()]) if (a.startsWith('#/following')) home.delete(a)
  const now = api.follow(handle, on)
  asked = Promise.allSettled([asked, now])
  if (on) void now.then((p) => toast(`You follow ${p.user.name} now. Their new laps are on Home, under Following`, { action: { label: 'Undo', run: () => void follow(handle, false).then(undone, () => toast("That wasn't undone. Try again.", { bad: true })) } }), () => {})
  return now
}
export const followed = (): Promise<unknown> => asked
/** A driver as their page shows them. Opened right after a press on Follow it waits for that: asked before it was kept, the page said "Follow" for good (SRV-77). */
export const driver = (handle: string): Promise<UserProfile> => asked.then(() => api.user(handle))
/** Takes the laps that are gone out of a list (WEB-138); one with none left is asked for from its start. */
export function without(k: Pick<Kept, 'items' | 'next' | 'done'>, gone: Gone, from?: Where): void {
  const n = k.items.length
  if ('beside' in k) k.beside = null   // asked for again
  k.items = k.items.filter((p) => !gone(p, from))
  if (n && !k.items.length) Object.assign(k, { next: null, done: false })
}
const FEW = 24
/** What stands on the laps that are left (the record, its driver's best) was measured with the one that is gone, whoever held it: said again as it is now (SRV-64). Of the first few; of the rest nothing
 *  is said until they are asked for. True: a card has changed. */
export function restood(k: Pick<Kept, 'items'>): Promise<boolean> {
  let on = asking.get(k)   // the page and what is kept of it are one list, and hear of it at once
  if (!on) asking.set(k, (on = again(k).finally(() => asking.delete(k))))
  return on
}
const asking = new WeakMap<object, Promise<boolean>>()
async function again(k: Pick<Kept, 'items'>): Promise<boolean> {
  const some = k.items.filter((p) => p.honour || p.toRecordS !== undefined), few = new Set(some.slice(0, FEW).map((p) => p.id))
  if (!some.length) return false
  const now = new Map(await Promise.all([...few].map(async (id) => [id, await standing(() => api.post(id)).catch(() => null)] as const)))
  let moved = false
  k.items = k.items.map((p) => {
    if (!some.some((q) => q.id === p.id)) return p
    const { honour, toRecordS, alone, ...rest } = p, q = now.get(p.id)
    if (q === null || (q && q.toRecordS === toRecordS && q.alone === alone && JSON.stringify(q.honour) === JSON.stringify(honour))) return p
    moved = true
    return { ...rest, ...(q?.honour ? { honour: q.honour } : {}), ...(q?.toRecordS === undefined ? {} : { toRecordS: q.toRecordS }), ...(q?.alone ? { alone: q.alone } : {}) }
  })
  return moved
}
export const whereOf = (address: string | null): Where => (address?.startsWith('#/following') ? 'following' : 'feed')
onGone((gone) => {
  beside.clear()
  for (const [address, k] of home) { without(k, gone, whereOf(address)); void restood(k) }
  if (watched) { without(watched, gone, whereOf(watched.home)); void restood(watched) }
})
export function patchFeed(id: string, p: Partial<LapPost>): void {
  early.delete(`post ${id}`)
  for (const k of [...home.values(), ...(watched ? [watched] : [])]) {
    const q = k.items.find((i) => i.id === id)
    if (q) Object.assign(q, p)
  }
}

/** A card's play button was pressed: the lap page plays the video (muted) as it opens. */
let play: string | null = null
export const playOnOpen = (id: string): void => void (play = id)
export function shouldPlay(id: string): boolean {
  const on = play === id
  play = null
  return on
}

/** The key of a request that may have to be made again (contracts.ts ShareDraft.key): the same for as long as it says the
 *  same thing, a new one for anything else, or once `forget` says that it was answered. `draft`: the name of a draft that
 *  outlives the page; its key does too, as a short sum of what it says (SRV-87). */
export function requestKey(draft = ''): { of: (what: unknown) => string; forget: () => void } {
  let [said = '', key = ''] = (draft ? askedAs()[draft] : null) ?? []
  const keep = (is?: [string, string]) => { if (draft) { const { [draft]: _, ...rest } = askedAs(); try { localStorage.setItem(ASKED, JSON.stringify(is ? { ...Object.fromEntries(Object.entries(rest).slice(-19)), [draft]: is } : rest)) } catch { /* no storage: for as long as the page is open */ } } }
  return {
    forget() { said = ''; keep() },
    of(what) {
      const now = draft ? sum(JSON.stringify(what)) : JSON.stringify(what)
      if (now !== said) { said = now; key = crypto.randomUUID(); keep([said, key]) }
      return key
    },
  }
}
const ASKED = 'pacer.asked'
const askedAs = (): Record<string, [string, string]> => { try { return JSON.parse(localStorage.getItem(ASKED) ?? '{}') as Record<string, [string, string]> } catch { return {} } }
/** What a draft says, in few letters. */
function sum(s: string): string {
  let h = 7, g = 11
  for (let i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); g = (Math.imul(g ^ s.charCodeAt(i), 0x5bd1e995) + i) | 0 }
  return `${s.length}.${h >>> 0}.${g >>> 0}`
}
/** The same where several are on their way at once, and two may say the same: `take` gives one that could not be sent the key it had, and `back` puts that by. */
export function sentKeys(): { take: (what: unknown) => string; back: (what: unknown, key: string) => void } {
  const all: [string, string][] = []
  return {
    take(what) { const now = JSON.stringify(what), i = all.findIndex(([said]) => said === now); return i < 0 ? crypto.randomUUID() : all.splice(i, 1)[0]![1] },
    back: (what, key) => void all.push([JSON.stringify(what), key]),
  }
}

// What a page will ask, asked for beside its files and not after them (SRV-92): as the address is read, or at the press that leads there (SocialApp.tsx `ahead`, SRV-96). On a slow line each round is a third of a second.
const early = new Map<string, Promise<unknown>>()
// Something was written, or the server says that something is another way now (online/wire.ts): what was asked before that is not handed to a page that opens after it.
addEventListener('pacer:changed', () => early.clear())
/** `f` now, for whoever asks `given` by that name. */
export function sooner(name: string, f: () => Promise<unknown>, forMs = 10_000): void {
  if (early.has(name)) return
  const p = f()
  p.catch(() => {})   // whoever wants it asks again, and says what is wrong
  early.set(name, p)
  setTimeout(() => { if (early.get(name) === p) early.delete(name) }, forMs)   // nobody came for it: by then it may be another way, or another reader
}
/** What was asked early is given once; from then on it is asked for as ever. */
export function given<T>(name: string, f: () => Promise<T>): Promise<T> {
  const p = early.get(name) as Promise<T> | undefined
  early.delete(name)
  return p ? p.catch(f) : f()
}
export const askEarly = (id: string): void => { if (!/^open|:/.test(id)) sooner(`post ${id}`, () => api.post(id), 30_000) }
export const postOf = (id: string): Promise<LapPost> => given(`post ${id}`, () => api.post(id))

/** The lap as a list has it that was looked at before: its page begins with that, and has the newest of it a moment later (SRV-96). Not one's own whose film is not there: the list was read before it was
 *  begun, and "Save a video", pressed on that, never heard of it. */
export function knownLap(id: string): LapPost | undefined {
  const p = inLists(id)
  return p && (p.media?.state === 'ready' || (mine !== undefined && p.author.handle !== mine)) ? p : undefined
}
function inLists(id: string): LapPost | undefined {
  for (const l of [...home.values(), ...(watched ? [watched] : [])]) { const p = l.items.find((x) => x.id === id); if (p) return p }
  return seenLap?.id === id ? seenLap : undefined
}
let seenLap: LapPost | null = null
export const sawLap = (p: LapPost): void => void (seenLap = p)
/** Whose this app is, once it was told (null: nobody's): one's own page asks for all of its parts at once then. */
let mine: string | null | undefined
export const mineIs = (handle: string | undefined): void => void (mine = handle ?? null)
export function askMine(): void {
  if (!mine) return
  const h = mine
  sooner(`user ${h}`, () => driver(h))
  sooner(`front ${h}`, () => api.userFront(h))
  sooner(`progress ${h}`, () => Promise.all([api.progress(h), api.goals()]))
}
