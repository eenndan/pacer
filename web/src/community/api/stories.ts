// 8 Stories and highlights (community.md §4.8). Collections: `stories`, `votes`, `highlights`, `~story-seen`, `reactions`.
import { joined } from '../../social/meanwhile'
import { SocialError } from '../../social/contracts'
import { resolve } from '../attach'
import { lost, reader, signedIn, visible, type Reader } from '../reader'
import { react, reactedTo } from '../reacted'
import { play } from '../scenes'
import { storiesScene, viewsScene } from '../scenes/stories.scene'
import { collection, newId } from '../store'
import { no, words } from '../text'
import { STORY_MS, type Attach, type Highlight, type Reacted, type Reaction, type Story, type StoryDraft, type Ring, type StoryRing, ringOf } from '../types'

interface Kept { id: string; by: string; at: number; attach?: Attach; words?: string; poll?: { ask: string; a: Attach; b: Attach; votes?: [number, number] } }
interface KeptVote { id: string; by: string; of: string; side: 0 | 1 }
interface KeptHighlight { id: string; by: string; title: string; stories: string[]; at: number }
const kept = collection<Kept>('stories'), votes = collection<KeptVote>('votes'), shelves = collection<KeptHighlight>('highlights'), seen = collection<{ id: string; by: string; at: number }>('~story-seen')
/** For useLive. */
export const STORIES = ['stories', 'votes', 'highlights', '~story-seen', 'reactions']

interface All { rows: (Kept & { reacted?: Reaction[] })[]; dress: (k: Kept) => Promise<Story | null> }
/** `old`: those that are over too, of the user's own. */
async function all(r: Reader, where: 'list' | 'page', old = false): Promise<All> {
  const now = Date.now(), own = (await kept.list()).filter((k) => visible(r, { by: k.by }, where) && (old || k.at + STORY_MS > now)), sample = (await play(r, storiesScene, undefined, where)).filter((m) => m.at + STORY_MS > now)
  const views = await play(r, viewsScene, own.filter((k) => k.by === r.id), 'page'), theirs = new Map<string, Reaction[]>(sample.map((m) => [`story:${m.id}`, m.it.reacted]))
  for (const v of views) if (v.it.what) theirs.set(`story:${v.it.of}`, [...(theirs.get(`story:${v.it.of}`) ?? []), v.it.what])
  const [of, looked, voted] = await Promise.all([reactedTo(r, theirs), seen.list(), votes.list()]), saw = new Set(looked.map((s) => s.id))
  const dress = async (k: Kept): Promise<Story | null> => {
    const base = { id: k.id, author: r.person(k.by)!, at: k.at, until: k.at + STORY_MS, ...(k.by === r.id || saw.has(`${r.id}|${k.id}`) ? { seen: true } : {}), ...(k.by === r.id ? { mine: true, views: views.filter((v) => v.it.of === k.id).length } : {}), ...(r.sample(k.by) ? { sample: true } : {}) }, reacted = of(`story:${k.id}`)
    if (k.poll) {
      const [a, b] = await Promise.all([resolve(k.poll.a, r), resolve(k.poll.b, r)]), mine = voted.find((v) => v.of === k.id && v.by === r.id)?.side, n: [number, number] = [...(k.poll.votes ?? [0, 0])]
      for (const v of voted) if (v.of === k.id && !r.blocked(v.by)) n[v.side]++
      return a.gone || b.gone ? null : { ...base, ...(reacted ? { reacted } : {}), body: { kind: 'poll', ask: k.poll.ask, a, b, ...(mine === undefined && k.by !== r.id ? {} : { votes: n }), ...(mine === undefined ? {} : { mine }) } }
    }
    const attach = await resolve(k.attach!, r)
    return attach.gone ? null : { ...base, ...(reacted ? { reacted } : {}), body: { kind: 'attach', attach, ...(k.words ? { words: k.words } : {}) } }
  }
  return { rows: [...own, ...sample.map((m) => ({ id: m.id, by: m.by, at: m.at, ...m.it }))].sort((a, b) => a.at - b.at), dress }
}
/** The reader's own first, then those with something unseen, then the last posted. In a ring the oldest is first. */
export async function stories(): Promise<StoryRing[]> {
  const r = await reader(), { rows, dress } = await all(r, 'list'), by = new Map<string, Story[]>()
  for (const s of await Promise.all(rows.map(dress))) if (s) by.set(s.author.id, [...(by.get(s.author.id) ?? []), s])
  return [...by.values()].map((stories): StoryRing => ({ author: stories[0]!.author, stories, unseen: stories.filter((s) => !s.seen).length }))
    .sort((a, b) => +(b.author.id === r.id) - +(a.author.id === r.id) || +!!b.unseen - +!!a.unseen || b.stories.at(-1)!.at - a.stories.at(-1)!.at)
}
/** The same without what is in them. */
export const rings = async (): Promise<Ring[]> => (await stories()).map(ringOf)
/** All of them, to be looked at from this driver's on. Online the server sends those about where the reader is, and the rest is asked for on the way. */
export const row = async (_of: string): Promise<StoryRing[]> => stories()
export const some = (ids: readonly string[]): Promise<Story[]> => Promise.all(ids.map((id) => story(id).catch(() => null))).then((all) => all.flatMap((s) => s ?? []))
export async function story(id: string): Promise<Story> {
  const { rows, dress } = await all(await reader(), 'page', true), k = rows.find((x) => x.id === id), s = k && (await dress(k))
  if (!s) throw lost('That story')
  return s
}
export async function addStory(d: StoryDraft): Promise<Story> {
  const r = await reader(), id = newId('st', d.key)
  signedIn(r)
  const refs = d.poll ? [d.poll.a, d.poll.b] : d.attach ? [d.attach] : []
  if (!refs.length) throw no('A story shows a lap or a comparison.')
  for (const x of refs) if ((await resolve(x, r)).gone) throw lost('That lap')
  await kept.change(id, (was) => was ?? { id, by: r.id, at: Date.now(), ...(d.poll ? { poll: { ...d.poll, ask: words(d.poll.ask, 80, 'Ask something.') } } : { attach: d.attach!, ...(d.words ? { words: words(d.words, 140) } : {}) }) })
  return story(id)
}
export async function removeStory(id: string): Promise<void> {
  const r = await reader(), k = await kept.get(id)
  if (k && k.by !== r.id) throw new SocialError('forbidden', "That isn't yours to delete.")
  await kept.remove(id)
}
export async function seenStory(id: string): Promise<void> {
  const r = await reader(), key = `${r.id}|${id}`
  if (!(await seen.get(key))) await seen.put({ id: key, by: r.id, at: Date.now() }).catch(() => {})
}
export async function reactToStory(id: string, what: Reaction | null): Promise<Reacted> {
  await react(`story:${id}`, what)
  return (await story(id)).reacted ?? { counts: {} }
}
/** Once: the answer shows how everyone voted. */
export async function vote(id: string, side: 0 | 1): Promise<Story> {
  const r = await reader(), key = `${r.id}|${id}`
  signedIn(r)
  await votes.change(key, (was) => was ?? { id: key, by: r.id, of: id, side })
  return story(id)
}
/** What a driver kept of their stories; one whose laps are gone is not among them. */
export async function highlights(handle: string): Promise<Highlight[]> {
  const r = await reader(), id = r.byHandle(handle)?.id
  if (!id || !visible(r, { by: id }, 'page')) return []
  const { rows, dress } = await all(r, 'page', true), by = new Map(rows.map((k) => [k.id, k]))
  return Promise.all((await shelves.list()).filter((h) => h.by === id).sort((a, b) => a.at - b.at).map(async (h) => ({ id: h.id, title: h.title, stories: (await Promise.all(h.stories.flatMap((s) => { const k = by.get(s); return k ? [dress(k)] : [] }))).flatMap((s) => s ?? []), ...(id === r.id ? { mine: true } : {}) })))
}
export async function putHighlight(d: { id?: string; key?: string; title: string; storyIds: string[]; /** As it was when one more was chosen: what another device put in meanwhile stays. */ was?: { title: string; storyIds: string[] } }): Promise<Highlight> {
  const r = await reader(), me = signedIn(r), id = d.id ?? newId('hl', d.key)
  const mine = new Set((await kept.list()).filter((k) => k.by === r.id).map((k) => k.id))
  await shelves.change(id, (was) => { if (was && was.by !== r.id) throw new SocialError('forbidden', "That isn't yours to change."); const all = was && d.was ? joined(d.was.storyIds, d.storyIds, was.stories) : d.storyIds; return { id, by: r.id, title: words(was && d.was && d.title === d.was.title ? was.title : d.title, 30, 'Give it a name.'), stories: all.filter((s) => mine.has(s)), at: was?.at ?? Date.now() } })
  return (await highlights(me.handle)).find((h) => h.id === id)!
}
export async function removeHighlight(id: string): Promise<void> { const r = await reader(); if ((await shelves.get(id))?.by === r.id) await shelves.remove(id) }
