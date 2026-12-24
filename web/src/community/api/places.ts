// 1 Comments and reactions at a place of a lap (community.md §4.1). The comment itself is social/localApi.ts's (`api.comment`, `api.comments`); here
// is what WEB-204 adds to one. Collections: `place-reactions`, `comment-more`, and `reactions` (reacted.ts).
import { api } from '../../social/api'
import { SocialError, type Comment } from '../../social/contracts'
import { mayReach, reader, lapsOf, lost, signedIn, visible } from '../reader'
import { react, reactedTo } from '../reacted'
import { play } from '../scenes'
import { placesScene } from '../scenes/places.scene'
import { collection } from '../store'
import { no } from '../text'
import { REACTIONS, REACTION_BIN_M, type Place, type PlaceReaction, type Reacted, type Reaction } from '../types'

interface KeptPlace { id: string; by: string; postId: string; atM: number; what: Reaction; at: number }
interface KeptMore { id: string; by: string; toM?: number; vs?: string; answered?: true }
const kept = collection<KeptPlace>('place-reactions'), more = collection<KeptMore>('comment-more')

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
/** A lap's comments with their stretch, compared lap, tick and reactions. */
export async function commentsAt(postId: string): Promise<Comment[]> {
  const [all, r, add] = await Promise.all([api.comments(postId), reader(), more.list()]), of = await reactedTo(r), by = new Map(add.map((m) => [m.id, m]))
  return all.map((c) => {
    const m = by.get(c.id), reacted = of(`comment:${c.id}`)
    return { ...c, ...(m?.toM === undefined ? {} : { toM: m.toM }), ...(m?.vs && r.lap(m.vs) ? { vs: m.vs } : {}), ...(m?.answered ? { answered: true as const } : {}), ...(reacted ? { reacted } : {}) }
  })
}
export async function commentAt(postId: string, text: string, at?: Place & { vs?: string }, key?: string, replyTo?: string): Promise<Comment> {
  if (at?.toM !== undefined && !(at.toM > at.atM)) throw no('A stretch ends after it begins, and not over the line.')
  const c = await api.comment(postId, text, at?.atM, key, replyTo), r = await reader()
  if (at && (at.toM !== undefined || at.vs)) await more.put({ id: c.id, by: r.id, ...(at.toM === undefined ? {} : { toM: at.toM }), ...(at.vs ? { vs: at.vs } : {}) })
  return { ...c, ...(at?.toM === undefined ? {} : { toM: at.toM }), ...(at?.vs ? { vs: at.vs } : {}) }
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
  await more.change(commentId, (was) => { const { answered: _, ...left } = was ?? { id: commentId, by: r.id }; return on ? { ...left, answered: true } : left })
}
