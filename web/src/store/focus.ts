// WEB-210: the corners a driver is working on, kept per track in this browser (studio/focus.json, LibraryController.focus_add, focus_replace,
// pre_promote_focus). The rules and the words are analysis/focus.ts's. The demo's list is held here and dies with the page.

import { covered, contextOf, isoDay, itemsOf, MAX_ITEMS, refusal, samples, todayIds, verdict, type Ctx, type Item, type Report } from '../analysis/focus'
import { tidy } from '../analysis/diary'
import type { Session } from '../contracts'
import { store } from '../app/store'
import { change, get, getAll } from './db'
import { homeOf, refsOf, type SessionRecord } from './sessions'

/** In `social`, whose records are told apart by what comes before the colon. */
export interface FocusRec { id: string; track: string; items: Item[] }
export const focusId = (track: string): string => `focus:${track}`
export interface Look { ctx: Ctx; items: Item[]; report: Report }

const EVENT = 'pacer-focus'
export const onFocus = (fn: () => void): (() => void) => {
  for (const e of [EVENT, 'pacer-diary', 'pacer-marks']) addEventListener(e, fn)
  return () => { for (const e of [EVENT, 'pacer-diary', 'pacer-marks']) removeEventListener(e, fn) }
}
let demo: { s: Session; items: Item[] } | null = null
const demoItems = (s: Session): Item[] => (demo?.s === s ? demo.items : [])

/** Whose list it is, and as which recording; null at a track without a name, or where the recording is not kept. */
async function who(s: Session): Promise<{ ctx: Ctx; all: SessionRecord[] } | null> {
  if (!s.track.name || !s.corners?.list.length) return null
  if (store.get().demo) return { ctx: contextOf(s, 'demo'), all: [] }
  const all = await getAll<SessionRecord>('sessions'), rec = homeOf(all, s.key, refsOf(store.get().files))
  return rec ? { ctx: contextOf(s, rec.id), all } : null
}
export async function look(s: Session): Promise<Look | null> {
  const w = await who(s)
  if (!w) return null
  const items = store.get().demo ? demoItems(s) : (await get<FocusRec>('social', focusId(s.track.name!)))?.items ?? []
  return { ctx: w.ctx, items, report: verdict(items, w.ctx, samples(s, items.map((i) => [i.enter, i.exit])), Object.fromEntries(w.all.map((r) => [r.id, r.diary])), isoDay(Date.now())!, !store.get().demo) }
}

/** The list as `next` makes it, in one step with the reading of it; what it answers instead of a list is why not. */
async function edit(s: Session, ctx: Ctx, next: (items: Item[]) => Item[] | string): Promise<string> {
  let why = ''
  const to = (was: Item[]): Item[] | null => { const n = next(was); return typeof n === 'string' ? (why = n, null) : todayIds(n, ctx) }
  if (store.get().demo) { const n = to(demoItems(s)); if (n) demo = { s, items: n } }
  else {
    const id = focusId(ctx.listTrack!)
    await change(['social'], [['social', id]], (was?: FocusRec) => {
      const n = to(was?.items ?? [])
      return !n ? [] : n.length ? [{ store: 'social', put: { id, track: ctx.listTrack!, items: n } satisfies FocusRec }] : [{ store: 'social', del: id }]
    })
  }
  dispatchEvent(new Event(EVENT))
  return why && `${why[0]!.toUpperCase()}${why.slice(1)}.`
}
const unmeasured = (n: number): string => `C${n} could not be measured on this session's clean laps`

export async function add(s: Session, cid: number): Promise<string> {
  const w = await who(s)
  if (!w) return ''
  const mine = itemsOf(s, [cid], w.ctx)
  return edit(s, w.ctx, (was) => refusal(w.ctx, was) || (covered(was, w.ctx.corners).has(cid) || was.length >= MAX_ITEMS ? was : mine.length ? [...was, ...mine] : unmeasured(cid)))
}
export async function remove(s: Session, item: Item): Promise<string> {
  const w = await who(s)
  return w ? edit(s, w.ctx, (was) => was.filter((i) => i.enter !== item.enter || i.exit !== item.exit)) : ''
}
export async function replace(s: Session, cids: readonly number[]): Promise<string> {
  const w = await who(s)
  if (!w) return ''
  const mine = itemsOf(s, cids, w.ctx)
  return edit(s, w.ctx, (was) => refusal(w.ctx, was) || (mine.length ? mine : unmeasured(cids[0]!)))
}
/** A first opening puts its top corners in the free places: never over one that is there, nor where no later session could be judged by them. */
export async function prefill(s: Session, cids: readonly number[]): Promise<void> {
  // The recording is kept a moment after it is shown, once its clock is known.
  let w = await who(s)
  for (let k = 0; !w && k < 60 && store.get().session === s && s.track.name; k++) { await new Promise((ok) => setTimeout(ok, 250)); w = await who(s) }
  if (!w || store.get().session !== s) return
  const { ctx } = w, all = itemsOf(s, cids, ctx)
  await edit(s, ctx, (was) => {
    if (refusal(ctx, was) || was.some((i) => i.rotation && ctx.rotation && i.rotation !== ctx.rotation)) return was
    const has = covered(was, ctx.corners)
    return [...was, ...all.filter((i) => !has.has(i.cid))].slice(0, Math.max(MAX_ITEMS, was.length))
  })
}
/** "Mark both dry": dry, and nothing else, into those of `ids` that say nothing yet. */
export async function markDry(ids: readonly string[]): Promise<void> {
  await change(['sessions'], [['sessions', null]], (all: SessionRecord[]) => all.filter((r) => ids.includes(r.id) && !r.diary).map((r) => ({ store: 'sessions' as const, put: { ...r, diary: tidy({ conditions: 'dry' }, Date.now()) } })))
  dispatchEvent(new Event('pacer-diary'))
}
