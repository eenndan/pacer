// 1 Comments and reactions at a place of a lap (community.md §4.1). The comment itself is social/localApi.ts's (`api.comment`, `api.comments`); here
// is what WEB-219 adds to one. Collections: `reactions` (on laps), `comment-more` (stretch, compared lap, drawing, tick), `comment-reactions`.
import { api } from '../../social/api'
import { SocialError, type Comment } from '../../social/contracts'
import type { LocalApi } from '../../social/localApi'
import { ME } from '../../social/localApi'
import { readDrawing, type Drawing } from '../../compare/drawing'
import { lapsOf, lost, reader, signedIn, visible, type Reader } from '../reader'
import { reactionsOn, seedOf } from '../scenes/places'
import { collection, touch } from '../store'
import { REACTIONS, REACTION_BIN_M, type Place, type PlaceReaction, type Reacted, type Reaction } from '../types'

interface KeptReaction { id: string; by: string; postId: string; atM: number; what: Reaction; at: number }
interface More { id: string; by: string; postId: string; toM?: number; vs?: string; drawing?: Drawing; /** By the lap's driver, whoever wrote the comment. */ answered?: boolean }
interface Said { id: string; by: string; commentId: string; what: Reaction }
const dropped = collection<KeptReaction>('reactions'), extra = collection<More>('comment-more'), felt = collection<Said>('comment-reactions')

/** What useLive listens to for a lap's places: `comments` is told by whoever writes one. */
export const PLACES = ['reactions', 'comment-more', 'comment-reactions', 'comments'] as const
export const saidOne = (): void => touch('comments')

const bin = (atM: number) => Math.floor(atM / REACTION_BIN_M)

/** Sample drivers do something again at this moment: pages that show places ask then. One timer for all. */
let timer = 0, due = Infinity
function wake(at: number): void {
  if (at >= due || !Number.isFinite(at)) return
  clearTimeout(timer)
  due = at
  timer = window.setTimeout(() => { due = Infinity; touch('~scenes') }, Math.min(864e5, Math.max(1000, at - Date.now() + 50)))
}
/** Has the pages asked again when a sample driver is due to answer, follow or like. */
export const stayAwake = async (): Promise<void> => wake((await (api as LocalApi).state()).until)

/** The reactions along a lap, by place. */
export async function placeReactions(postId: string): Promise<PlaceReaction[]> {
  const r = await reader(), post = (await lapsOf([postId], r)).get(postId)
  if (!post) return []
  const own = post.author.id === ME, sample = r.people.filter((u) => r.sample(u.id) && visible(r, { by: u.id }) && !r.blocked(u.id))
  // Only what others can see is reacted to by others.
  const theirs = post.visibility === 'public' && !post.source && !post.demo && (own || r.sample(post.author.id)) ? reactionsOn(post, sample, Date.now(), own ? post.createdAt : undefined) : { list: [], next: Infinity }
  wake(theirs.next)
  const kept = (await dropped.list()).filter((x) => x.postId === postId && visible(r, { by: x.by })).flatMap((x): PlaceReaction[] => {
    const u = r.person(x.by)
    return u && REACTIONS.includes(x.what) ? [{ atM: x.atM, what: x.what, at: x.at, user: { id: u.id, handle: u.handle, name: u.name }, ...(x.by === r.id ? { mine: true as const } : {}) }] : []
  })
  return [...theirs.list, ...kept].sort((a, b) => a.atM - b.atM)
}
/** null takes mine back. One a person per REACTION_BIN_M. */
export async function reactAt(postId: string, atM: number, what: Reaction | null): Promise<PlaceReaction[]> {
  const r = await reader(), me = signedIn(r), post = r.lap(postId)
  if (!post) throw lost('That lap')
  if (post.commentsFor) throw new SocialError('forbidden', `${post.author.name} doesn't take reactions from everyone.`)
  if (!(atM >= 0 && atM <= post.track.lengthM * 1.5)) throw new SocialError('invalid', "That place isn't on this lap.")
  const id = `${me.id}:${postId}:${bin(atM)}`
  if (what === null) await dropped.remove(id)
  else await dropped.put({ id, by: me.id, postId, atM: Math.round(atM * 10) / 10, what, at: Date.now() })
  return placeReactions(postId)
}
/** Mine in the stretch a place lies in. */
export const mineAt = (all: readonly PlaceReaction[], atM: number): PlaceReaction | undefined => all.find((x) => x.mine && bin(x.atM) === bin(atM))

/** A lap's comments with their stretch, compared lap, tick, drawing and reactions, oldest first. */
export async function commentsAt(postId: string): Promise<Comment[]> {
  const [r, all, more, said] = await Promise.all([reader(), api.comments(postId), extra.list(), felt.list()])
  void stayAwake()
  const beside = new Map(more.filter((m) => m.postId === postId).map((m) => [m.id, m]))
  return all.map((c): Comment => {
    const m = beside.get(c.id), seeded = c.vs && !r.lap(c.vs) ? { vs: undefined } : {}, drawing = m?.drawing && readDrawing(m.drawing)
    const own = m && m.by === c.author.id ? { ...(m.toM !== undefined && c.atM !== undefined ? { toM: m.toM } : {}), ...(m.vs && r.lap(m.vs) ? { vs: m.vs } : {}), ...(drawing ? { drawing } : {}) } : {}
    const tick = m?.answered ?? c.answered
    return { ...c, ...seeded, ...own, answered: tick ? true : undefined, reacted: reactedOf(c, said, r) }
  })
}
/** Sample drivers react to what sample drivers said; the reader's own is counted with them. */
function reactedOf(c: Comment, said: readonly Said[], r: Reader): Reacted {
  const counts: Reacted['counts'] = {}, add = (what: Reaction, n = 1) => { if (n) counts[what] = (counts[what] ?? 0) + n }
  if (c.id.startsWith('~q.') && !c.replyTo) { const h = seedOf(`felt ${c.id}`); if (h % 3) add((['fire', 'clean', 'how', 'late', 'fire'] as const)[h % 5]!, 1 + (h >>> 5) % 4) }
  let mine: Reaction | undefined
  for (const s of said) if (s.commentId === c.id && REACTIONS.includes(s.what) && visible(r, { by: s.by })) { add(s.what); if (s.by === r.id) mine = s.what }
  return { counts, ...(mine ? { mine } : {}) }
}

export interface CommentPlace extends Partial<Place> { vs?: string; drawing?: Drawing }
export async function commentAt(postId: string, text: string, at: CommentPlace = {}, key?: string, replyTo?: string): Promise<Comment> {
  const { atM, toM, vs, drawing } = at, post = (await reader()).lap(postId)
  if (toM !== undefined && (atM === undefined || toM < atM || (post && toM > post.track.lengthM * 1.5))) throw new SocialError('invalid', "That stretch isn't on this lap.")
  if (drawing && !readDrawing(drawing)) throw new SocialError('invalid', "That drawing can't be kept.")
  const c = await api.comment(postId, text, atM, key, replyTo)
  if (toM !== undefined || vs || drawing) await extra.put({ id: c.id, by: c.author.id, postId, ...(toM === undefined ? {} : { toM: Math.round(toM * 10) / 10 }), ...(vs ? { vs } : {}), ...(drawing ? { drawing } : {}) })
  saidOne()
  return (await commentsAt(postId)).find((x) => x.id === c.id) ?? c
}
export async function reactToComment(id: string, what: Reaction | null): Promise<Reacted> {
  const r = await reader(), me = signedIn(r), key = `${me.id}:${id}`
  if (what === null) await felt.remove(key)
  else await felt.put({ id: key, by: me.id, commentId: id, what })
  const c = (await (api as LocalApi).state()).comments.find((x) => x.id === id)
  if (!c) throw lost('That comment')
  return reactedOf(c, await felt.list(), r)
}
/** By the lap's driver: the question is answered. */
export async function markAnswered(postId: string, commentId: string, on = true): Promise<void> {
  const r = await reader(), me = signedIn(r), post = r.lap(postId)
  if (!post) throw lost('That lap')
  if (post.author.id !== me.id) throw new SocialError('forbidden', "Only the lap's driver can mark a question as answered.")
  const by = (await api.comments(postId)).find((c) => c.id === commentId)?.author.id
  if (!by) throw lost('That comment')
  await extra.change(commentId, (was) => ({ ...(was ?? { id: commentId, by, postId }), answered: on }))
}

/** What sample drivers dropped on the reader's own laps, newest first, for Activity. */
export async function reactionsToMine(): Promise<{ postId: string; reactions: PlaceReaction[] }[]> {
  const r = await reader()
  if (!r.me) return []
  const mine = r.posts.filter((p) => p.author.id === r.id && !p.source && !p.demo).slice(0, 30)
  return Promise.all(mine.map(async (p) => ({ postId: p.id, reactions: (await placeReactions(p.id)).filter((x) => !x.mine) })))
}
export type { More as CommentMore }
