// WEB-210: the corners a driver is working on, kept per track in this browser (studio/focus.json, LibraryController.focus_add, focus_replace,
// pre_promote_focus). The rules and the words are analysis/focus.ts's. They are kept on the track's card for the next session (WEB-282, card.ts).

import { covered, contextOf, isoDay, itemsOf, MAX_ITEMS, refusal, samples, todayIds, verdict, type Ctx, type Item, type Report } from '../analysis/focus'
import { tidy } from '../analysis/diary'
import type { Session } from '../contracts'
import { store } from '../app/store'
import { onKept } from '../community/store'
import { card, cardId, CARDS, edit as keep, newCorner, type Corner } from './card'
import { change, getAll } from './db'
import { homeOf, refsOf, type SessionRecord } from './sessions'

/** As an older build kept them, in `social`, and as its backups have them: card.ts takes them over. */
export interface FocusRec { id: string; track: string; items: Item[] }
/** `loose`: the corners of the card that were not measured on a recording of one's own. They take places too. */
export interface Look { ctx: Ctx; items: Item[]; loose: number; report: Report }

export const onFocus = (fn: () => void): (() => void) => {
  const off = onKept((all) => { if (all.includes(CARDS)) fn() })
  for (const e of ['pacer-diary', 'pacer-marks']) addEventListener(e, fn)
  return () => { off(); for (const e of ['pacer-diary', 'pacer-marks']) removeEventListener(e, fn) }
}
const idOf = (track: string): string => cardId('me', track, store.get().demo)
const based = (all: readonly Corner[]): Item[] => all.flatMap((c) => c.base ?? [])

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
  const all = (await card(idOf(s.track.name!)))?.corners ?? [], items = based(all)
  return { ctx: w.ctx, items, loose: all.length - items.length, report: verdict(items, w.ctx, samples(s, items.map((i) => [i.enter, i.exit])), Object.fromEntries(w.all.map((r) => [r.id, r.diary])), isoDay(Date.now())!, !store.get().demo) }
}

/** The list as `next` makes it, in one step with the reading of it; what it answers instead of a list is why not. `loose`: the places taken by others. */
async function edit(ctx: Ctx, next: (items: Item[], loose: number) => Item[] | string, auto = false): Promise<string> {
  let why = ''
  const track = ctx.listTrack!
  await keep({ id: idOf(track), by: 'me', name: track }, (was) => {
    const old = based(was), n = next(old, was.length - old.length)
    if (typeof n === 'string') { why = n; return null }
    // A corner is known by its stretch; what the card says beside it stays with it.
    const left = was.filter((c) => !c.base), now = todayIds(n, ctx).map((i): Corner => {
      const had = was.find((c) => c.base?.enter === i.enter && c.base.exit === i.exit) ?? left.find((c) => c.pair && c.pair.here >= i.enter && c.pair.here <= i.exit)
      if (had && !had.base) left.splice(left.indexOf(had), 1)
      return had ? { ...had, base: i, ...(had.pair ? {} : { n: i.cid }) } : newCorner({ n: i.cid, left: i.direction > 0, base: i, ...(auto ? { auto: true as const } : {}) })
    })
    return [...now, ...left].slice(0, Math.max(MAX_ITEMS, was.length))
  })
  return why && `${why[0]!.toUpperCase()}${why.slice(1)}.`
}
/** What a corner measured on this recording, as the list has it (WEB-282: for one picked in a comparison); null: it can be no baseline. */
export async function baseOf(s: Session, cid: number): Promise<Item | null> {
  const w = await who(s)
  return w && !refusal(w.ctx) ? itemsOf(s, [cid], w.ctx)[0] ?? null : null
}
const unmeasured = (n: number): string => `C${n} could not be measured on this session's clean laps`

export async function add(s: Session, cid: number): Promise<string> {
  const w = await who(s)
  if (!w) return ''
  const mine = itemsOf(s, [cid], w.ctx)
  return edit(w.ctx, (was, loose) => refusal(w.ctx, was) || (covered(was, w.ctx.corners).has(cid) || was.length + loose >= MAX_ITEMS ? was : mine.length ? [...was, ...mine] : unmeasured(cid)))
}
export async function remove(s: Session, item: Item): Promise<string> {
  const w = await who(s)
  return w ? edit(w.ctx, (was) => was.filter((i) => i.enter !== item.enter || i.exit !== item.exit)) : ''
}
export async function replace(s: Session, cids: readonly number[]): Promise<string> {
  const w = await who(s)
  if (!w) return ''
  const mine = itemsOf(s, cids, w.ctx)
  return edit(w.ctx, (was) => refusal(w.ctx, was) || (mine.length ? mine : unmeasured(cids[0]!)))
}
/** A first opening puts its top corners in the free places: never over one that is there, nor where no later session could be judged by them. */
export async function prefill(s: Session, cids: readonly number[]): Promise<void> {
  // The recording is kept a moment after it is shown, once its clock is known.
  let w = await who(s)
  for (let k = 0; !w && k < 60 && store.get().session === s && s.track.name; k++) { await new Promise((ok) => setTimeout(ok, 250)); w = await who(s) }
  if (!w || store.get().session !== s) return
  const { ctx } = w, all = itemsOf(s, cids, ctx)
  await edit(ctx, (was, loose) => {
    if (refusal(ctx, was) || was.some((i) => i.rotation && ctx.rotation && i.rotation !== ctx.rotation)) return was
    const has = covered(was, ctx.corners)
    return [...was, ...all.filter((i) => !has.has(i.cid))].slice(0, Math.max(MAX_ITEMS - loose, was.length))
  }, true)
}
/** "Mark both dry": dry, and nothing else, into those of `ids` that say nothing yet. */
export async function markDry(ids: readonly string[]): Promise<void> {
  await change(['sessions'], [['sessions', null]], (all: SessionRecord[]) => all.filter((r) => ids.includes(r.id) && !r.diary).map((r) => ({ store: 'sessions' as const, put: { ...r, diary: tidy({ conditions: 'dry' }, Date.now()) } })))
  dispatchEvent(new Event('pacer-diary'))
}
