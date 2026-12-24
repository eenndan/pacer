// 8 Stories and highlights (community.md §4.8). Collections: `stories`, `votes`, `highlights`, `~story-seen`.
import type { Highlight, Reacted, Reaction, Story, StoryDraft, StoryRing } from '../types'
import { soon } from './stub'

/** The reader's own first, then those with something unseen, then the last posted. */
export const stories = (): Promise<StoryRing[]> => Promise.resolve([])
export const addStory = (_d: StoryDraft): Promise<Story> => soon()
export const removeStory = (_id: string): Promise<void> => soon()
export const seenStory = (_id: string): Promise<void> => Promise.resolve()
export const reactToStory = (_id: string, _what: Reaction | null): Promise<Reacted> => soon()
export const vote = (_id: string, _side: 0 | 1): Promise<Story> => soon()
export const highlights = (_handle: string): Promise<Highlight[]> => Promise.resolve([])
export const putHighlight = (_d: { id?: string; title: string; storyIds: string[] }): Promise<Highlight> => soon()
export const removeHighlight = (_id: string): Promise<void> => soon()
