// For ComparePlayer and any other bar with pins (WEB-219): a lap's comments as its pins and drawings.
//   const thread = useThread(post.id), corners = useCorners(post)
//   <ComparePlayer pins={pinsOf(post, thread.data, corners)} drawings={drawingsOf(thread.data)} onSave={(d, text) => saveDrawing(post, vs, d, text)} />
import type { Drawing } from '../compare/drawing'
import { commentAt } from '../community/api/places'
import type { Comment, LapPost } from '../social/contracts'
import { requestKey } from '../social/kept'
import type { Corner } from '../social/learn'
import { momentOf } from './words'

export interface CommentPin { id: string; at: number; label: string; kind: 'comment' | 'drawing' }
export const pinsOf = (post: Pick<LapPost, 'trace'>, all: readonly Comment[] | null, corners: readonly Corner[] = []): CommentPin[] =>
  (all ?? []).flatMap((c) => (c.atM === undefined || c.replyTo ? [] : [{ id: c.id, at: c.atM / post.trace.lengthM, kind: c.drawing ? 'drawing' as const : 'comment' as const, label: `${c.author.name} at ${momentOf(post, corners, c.atM).text}: ${c.text}` }]))
export const drawingsOf = (all: readonly Comment[] | null): Drawing[] => (all ?? []).flatMap((c) => c.drawing ?? [])
const key = requestKey()
/** A drawing with its words becomes a comment at its place. */
export const saveDrawing = (post: Pick<LapPost, 'id' | 'trace'>, vs: string | null, d: Drawing, text: string): Promise<Comment> =>
  commentAt(post.id, text || 'Look at this.', { atM: d.at * post.trace.lengthM, drawing: d, ...(vs ? { vs } : {}) }, key.of([post.id, vs, d, text])).then((c) => { key.forget(); return c })
