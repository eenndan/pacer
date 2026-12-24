// 10 Collections (community.md §4.10). Collections: `sets`, `set-items`. The shelf (`api.saved`) stays as it is.
import type { Collection, CollectionDraft } from '../types'
import { soon } from './stub'

/** One driver's, or everyone's public ones. */
export const collections = (_handle?: string): Promise<Collection[]> => Promise.resolve([])
export const collectionOf = (_id: string): Promise<Collection> => soon()
export const putCollection = (_d: CollectionDraft): Promise<Collection> => soon()
export const removeCollection = (_id: string): Promise<void> => soon()
/** `note` alone changes the note. */
export const collect = (_id: string, _postId: string, _on = true, _note?: string): Promise<Collection> => soon()
