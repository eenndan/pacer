// 1 Comments and reactions at a place of a lap (community.md §4.1). The comment itself is social/localApi.ts's (`api.comment`, `api.comments`); here
// is what WEB-204 adds to one. Collections: `place-reactions`, `comment-more`, and `reactions` (reacted.ts).
import { api } from '../../social/api'
import { SocialError, type Comment } from '../../social/contracts'
import type { LocalApi } from '../../social/localApi'
import { readDrawing, type Drawing } from '../../compare/drawing'
import { mayReach, reader, lapsOf, lost, signedIn, visible } from '../reader'
import { react, reactedTo } from '../reacted'
import { play, soonest } from '../scenes'
import { placesScene } from '../scenes/places.scene'
import { seedOf } from '../scenes/threads'
import { collection, touch } from '../store'
import { no } from '../text'
import { REACTIONS, REACTION_BIN_M, type CommentPage, type Order, type Place, type PlaceReaction, type Reacted, type Reaction } from '../types'

interface KeptPlace { id: string; by: string; postId: string; atM: number; what: Reaction; at: number }
interface KeptMore { id: string; by: string; toM?: number; vs?: string; drawing?: Drawing; /** false: ticked off no more, though the sample's own word was that it is. */ answered?: boolean }
const kept = collection<KeptPlace>('place-reactions'), more = collection<KeptMore>('comment-more')

/** What a page of a lap's places listens to (use.ts); `comments` is told by whoever writes, likes or deletes one. */
export const PLACES = ['place-reactions', 'comment-more', 'reactions', 'comments'] as const
export const saidOne = (): void => touch('comments')
/** Mine in the stretch a place lies in. */
export const mineAt = (all: readonly PlaceReaction[], atM: number): PlaceReaction | undefined => all.find((x) => x.mine && Math.floor(x.atM / REACTION_BIN_M) === Math.floor(atM / REACTION_BIN_M))

/** The reactions along a lap, by place. */
export async function placeReactions(postId: string): Promise<PlaceReaction[]> {
  const r = await reader(), post = (await lapsOf([postId], r)).get(postId)
  if (!post) throw lost('That lap')
  const mine = (await kept.list()).filter((k) => k.postId === postId && visible(r, { by: k.by }, 'page')), theirs = await play(r, placesScene, post, 'page')
  return [...mine.map((k) => ({ ...k })), ...theirs.map((m) => ({ ...m.it, by: m.by, at: m.at }))].flatMap((k): PlaceReaction[] => {
    const u = r.person(k.by)
    return u ? [{ atM: k.atM, what: k.what, at: k.at, user: { id: u.id, handle: u.handle, name: u.name }, ...(u.id === r.id ? { mine: true as const } : {}), ...(r.sample(u.id) ? { sample: true } : {}) }] : []
  }).sort((a, b) => a.atM - b.atM)
}
/** null takes mine back. One a person per REACTION_BIN_M. */
export async function reactAt(postId: string, atM: number, what: Reaction | null): Promise<PlaceReaction[]> {
  const r = await reader(), post = r.lap(postId), id = `${r.id}|${postId}|${Math.floor(atM / REACTION_BIN_M)}`
  signedIn(r)
  if (!post) throw lost('That lap')
  if (post.commentsFor || !mayReach(r, post.author.id)) throw new SocialError('forbidden', "This driver doesn't take reactions from everyone.")
  if (!(atM >= 0) || (what && !REACTIONS.includes(what))) throw no("That place isn't on the lap.")
  if (what === null) await kept.remove(id)
  else await kept.put({ id, by: r.id, postId, atM: Math.round(atM), what, at: Date.now() })
  return placeReactions(postId)
}
/** What sample drivers felt about the threads they began. */
const liked = (c: Comment): Reaction[] => {
  const h = seedOf(`felt ${c.id}`)
  return c.id.startsWith('~q.') && !c.replyTo && h % 3 ? Array.from({ length: 1 + ((h >>> 5) % 4) }, () => (['fire', 'clean', 'how', 'late', 'fire'] as const)[h % 5]!) : []
}
/** A lap's comments with their stretch, compared lap, drawing, tick and reactions. */
export async function commentsAt(postId: string): Promise<Comment[]> {
  const [all, r, add] = await Promise.all([api.comments(postId), reader(), more.list()]), of = await reactedTo(r, new Map(all.map((c) => [`comment:${c.id}`, liked(c)]))), by = new Map(add.map((m) => [m.id, m]))
  soonest((await (api as LocalApi).state()).until)   // somebody answers then
  return all.map((c): Comment => {
    const m = by.get(c.id), vs = m?.vs ?? c.vs, reacted = of(`comment:${c.id}`), drawing = m?.drawing && readDrawing(m.drawing)
    return { ...c, ...(m?.toM === undefined ? {} : { toM: m.toM }), vs: vs && r.lap(vs) ? vs : undefined, answered: (m?.answered ?? c.answered) || undefined, ...(drawing ? { drawing } : {}), ...(reacted ? { reacted } : {}) }
  })
}
/** The comments a page of threads at a time (SRV-75), in an order; `also`: one that has to be among them, with its thread. Here they are few, and all are in this browser: one page. */
export const threadAt = async (postId: string, _order: Order, _cursor: string | null, _also?: string): Promise<CommentPage> => { const items = await commentsAt(postId); return { items, total: items.length, next: null } }
/** What the lap itself shows of them, and a card: all, or where there are very many the ones worth the most, and those of its driver. */
export const gistAt = async (postId: string): Promise<Omit<CommentPage, 'next'>> => { const items = await commentsAt(postId); return { items, total: items.length } }
export interface CommentPlace extends Partial<Place> { vs?: string; drawing?: Drawing }
export async function commentAt(postId: string, text: string, at: CommentPlace = {}, key?: string, replyTo?: string): Promise<Comment> {
  const { atM, toM, vs, drawing } = at, beside = { ...(toM === undefined ? {} : { toM: Math.round(toM * 10) / 10 }), ...(vs ? { vs } : {}), ...(drawing ? { drawing } : {}) }
  if (toM !== undefined && !(atM !== undefined && toM > atM)) throw no('A stretch ends after it begins, and not over the line.')
  if (drawing && !readDrawing(drawing)) throw no("That drawing can't be kept.")
  const c = await api.comment(postId, text, atM, key, replyTo), r = await reader()
  if (Object.keys(beside).length) await more.put({ id: c.id, by: r.id, ...beside })
  saidOne()
  return { ...c, ...beside }
}
export async function reactToComment(id: string, what: Reaction | null): Promise<Reacted> {
  await react(`comment:${id}`, what)
  return (await reactedTo(await reader()))(`comment:${id}`) ?? { counts: {} }
}
/** By the lap's driver: the question is answered. */
export async function markAnswered(postId: string, commentId: string, on = true): Promise<void> {
  const r = await reader()
  signedIn(r)
  if (r.lap(postId)?.author.id !== r.id) throw new SocialError('forbidden', "Only the lap's driver can tick that off.")
  await more.change(commentId, (was) => { const { answered: _, ...left } = was ?? { id: commentId, by: r.id }; return { ...left, answered: on } })
}
