// 10 Collections (community.md §4.10). Collections: `sets`, `set-items`. The shelf (`api.saved`) stays as it is.
import { meanwhile } from '../../social/meanwhile'
import { cut } from '../../boards/cut'
import { SocialError, VISIBILITIES, type LapPost, type Visibility } from '../../social/contracts'
import { matches } from '../../social/maths'
import { lapsOf, lost, reader, signedIn, visible, type Reader } from '../reader'
import { play } from '../scenes'
import { collectionsScene } from '../scenes/collections.scene'
import { collection, newId } from '../store'
import { no, words } from '../text'
import { COLLECTION_MAX, type Collection, type CollectionDraft, type ShelfPage } from '../types'

interface Kept { id: string; by: string; title: string; about: string; visibility: Visibility; at: number }
interface KeptItem { id: string; by: string; set: string; post: string; note?: string; at: number }
const kept = collection<Kept>('sets'), items = collection<KeptItem>('set-items')
/** For useLive. */
export const COLLECTIONS = ['sets', 'set-items']

async function rows(r: Reader, where: 'list' | 'page'): Promise<{ row: Kept; in: { post: string; note?: string }[] }[]> {
  const all = (await items.list()).sort((a, b) => a.at - b.at), own = (await kept.list()).map((k) => ({ row: k, in: all.filter((i) => i.set === k.id).map(({ post, note }) => ({ post, ...(note ? { note } : {}) })) }))
  const sample = (await play(r, collectionsScene, undefined, where)).map((m) => ({ row: { id: m.id, by: m.by, at: m.at, title: m.it.title, about: m.it.about, visibility: 'public' as const }, in: m.it.items.map((post) => ({ post })) }))
  return [...own, ...sample].filter(({ row }) => visible(r, { by: row.by, visibility: row.visibility }, where)).sort((a, b) => b.row.at - a.row.at)
}
/** A lap that went, or that the reader may not see, is left out without a word. */
async function dress(r: Reader, { row, in: all }: Awaited<ReturnType<typeof rows>>[number]): Promise<Collection> {
  const laps = await lapsOf(all.map((i) => i.post), r)
  return { id: row.id, owner: r.person(row.by)!, title: row.title, about: row.about, visibility: row.visibility, items: all.flatMap(({ post, note }) => { const p: LapPost | undefined = laps.get(post); return p ? [{ post: p, ...(note ? { note } : {}) }] : [] }), ...(row.by === r.id ? { mine: true } : {}), ...(r.sample(row.by) ? { sample: true } : {}) }
}
/** One driver's, or everyone's, the last made first. */
export async function collections(handle?: string): Promise<Collection[]> {
  const r = await reader(), id = handle ? r.byHandle(handle)?.id : undefined
  return Promise.all((await rows(r, handle ? 'page' : 'list')).filter(({ row }) => !handle || row.by === id).map((x) => dress(r, x)))
}
/** Everyone's a page at a time, each as its card shows it: its first laps and how many there are. `q`: of those with it in their title or text. */
export async function shelf(q: string, cursor: string | null): Promise<ShelfPage> {
  const all = (await collections()).filter((c) => matches(c.title, q) > 0 || matches(c.about, q) > 0)
  return { ...cut(all.map((c) => ({ ...c, items: c.items.slice(0, 4), of: c.items.length })), cursor, 8), total: all.length }
}
export async function collectionOf(id: string): Promise<Collection> {
  const r = await reader(), x = (await rows(r, 'page')).find(({ row }) => row.id === id)
  if (!x) throw lost('That collection')
  return dress(r, x)
}
/** A new one, or with `id` another title, text or audience for one's own. */
export async function putCollection(d: CollectionDraft): Promise<Collection> {
  const r = await reader(), id = d.id ?? newId('co', d.key)
  signedIn(r)
  if (!VISIBILITIES.includes(d.visibility)) throw no("That can't be chosen here.")
  await kept.change(id, (was) => { if (d.id && was?.by !== r.id) throw new SocialError('forbidden', "That isn't yours to change."); const { title, about, visibility } = { ...(was && d.was ? was : {}), ...meanwhile({ title: d.title, about: d.about, visibility: d.visibility, was: d.was }, was ?? {}, { title: 'the name', about: 'what it is about', visibility: 'who sees it' }) }; return { id, by: r.id, title: words(title, 60, 'Give it a name.'), about: words(about, 160), visibility: visibility!, at: was?.at ?? Date.now() } })
  return collectionOf(id)
}
async function own(id: string): Promise<Reader> { const r = await reader(); if ((await kept.get(id))?.by !== r.id) throw new SocialError('forbidden', "That isn't yours to change."); return r }
export async function removeCollection(id: string): Promise<void> {
  await own(id)
  await items.remove(...(await items.list()).flatMap((i) => (i.set === id ? i.id : [])))
  await kept.remove(id)
}
/** Puts a lap in, or takes it out. Without a `note` the one there is stays; '' takes it away. */
export async function collect(id: string, postId: string, on = true, note?: string): Promise<Collection> {
  const r = await own(id), key = `${id}|${postId}`
  if (!on) await items.remove(key)
  else {
    if (!r.lap(postId)) throw lost('That lap')
    if ((await items.list()).filter((i) => i.set === id && i.id !== key).length >= COLLECTION_MAX) throw no(`${COLLECTION_MAX} laps at most.`)
    await items.change(key, (was) => { const { note: _, ...left } = was ?? { id: key, by: r.id, set: id, post: postId, at: Date.now(), note: undefined }, n = note === undefined ? was?.note : words(note, 140); return { ...left, ...(n ? { note: n } : {}) } })
  }
  return collectionOf(id)
}
/** Its laps in this order; one it does not name stays in the place it has. */
export async function orderLaps(id: string, laps: readonly string[]): Promise<Collection> {
  await own(id)
  const had = (await items.list()).filter((i) => i.set === id).sort((a, b) => a.at - b.at), at = new Map(laps.map((x, i) => [x, i])), first = had[0]?.at ?? Date.now(), said = had.filter((x) => at.has(x.post)).sort((a, b) => at.get(a.post)! - at.get(b.post)!)
  const now = had.map((x) => (at.has(x.post) ? said.shift()! : x))
  for (const [i, x] of now.entries()) if (x.at !== first + i) await items.change(x.id, (was) => ({ ...(was ?? x), at: first + i }))
  return collectionOf(id)
}
/** That one looked at it is said to somebody else, which takes a server. */
export const looked = async (id: string, _on = true): Promise<Collection> => collectionOf(id)
