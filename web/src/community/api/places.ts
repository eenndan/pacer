// 1 Comments and reactions at a place of a lap (community.md §4.1). The comment itself is social/localApi.ts's (`api.comment`, `api.comments`); here
// is what WEB-204 adds to one. Collections: `reactions`, `comment-more`.
import type { Comment } from '../../social/contracts'
import type { Place, PlaceReaction, Reacted, Reaction } from '../types'
import { soon } from './stub'

/** The reactions along a lap, by place. */
export const placeReactions = (_postId: string): Promise<PlaceReaction[]> => Promise.resolve([])
/** null takes mine back. One a person per REACTION_BIN_M. */
export const reactAt = (_postId: string, _atM: number, _what: Reaction | null): Promise<PlaceReaction[]> => soon()
/** A lap's comments with their stretch, compared lap, tick and reactions. */
export const commentsAt = (_postId: string): Promise<Comment[]> => Promise.resolve([])
export const commentAt = (_postId: string, _text: string, _at?: Place & { vs?: string }, _key?: string, _replyTo?: string): Promise<Comment> => soon()
export const reactToComment = (_id: string, _what: Reaction | null): Promise<Reacted> => soon()
/** By the lap's driver: the question is answered. */
export const markAnswered = (_postId: string, _commentId: string, _on = true): Promise<void> => soon()
