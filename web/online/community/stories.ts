// Stands in for src/community/api/stories.ts in the online build: what the server answers is asked of it, the rest is the page's own.
import type * as own from '../../src/community/api/stories'
import { rowOf } from '../../src/stories/near'
import { lend } from '../laid'
import { ask } from '../wire'

export * from '../../src/community/api/stories'
const q = <K extends keyof typeof own>(name: K) => ((...args: unknown[]) => ask(`community/stories/${name}`, args)) as unknown as (typeof own)[K]
export const stories = q('stories')
export const rings = q('rings')
export const row: typeof own.row = async (of) => rowOf(await ask('community/stories/row', [of]))
export const some = q('some')
export const story = q('story')
const add = q('addStory')
export const addStory: typeof own.addStory = async (d) => { const s = await add(d); if ('attach' in d && d.attach?.kind === 'compare') lend(d.attach.b, d.attach.a); return s }
export const removeStory = q('removeStory')
export const seenStory = q('seenStory')
export const reactToStory = q('reactToStory')
export const vote = q('vote')
export const highlights = q('highlights')
export const putHighlight = q('putHighlight')
export const removeHighlight = q('removeHighlight')
