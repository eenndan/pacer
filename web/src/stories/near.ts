// Which stories are needed where the reader is (SRV-81): a row of them is 0.9 MB where many post, and four or five are nearly to be seen. Said by the page as it goes on (Viewer.tsx) and by the
// server for the first look (server/src/domains/talk/stories.ts), so it imports only types.
import type { Story, StoryRing } from '../community/types'

type Some = { id: string; seen?: boolean }
/** Where a driver's stories begin for the reader. */
export const first = (r: { stories: readonly Some[] }): number => Math.max(0, r.stories.findIndex((s) => !s.seen))
/** The one that is on, those about it, and the first of the drivers beside it: `st-beside` shows two on each side. */
export function near(rings: readonly { stories: readonly Some[] }[], r: number, s: number): string[] {
  const own = rings[r]?.stories ?? [], next = rings[r + 1]
  return [own[s], own[s + 1], own[s + 2], own[s - 1], ...[1, -1, 2, -2].map((d) => { const q = rings[r + d]; return q?.stories[first(q)] }), next?.stories[first(next) + 1]].flatMap((x) => x?.id ?? [])
}
/** A row whose stories are told of and not there yet, but for `there`. */
export interface Row { rings: { author: StoryRing['author']; stories: Pick<Story, 'id' | 'at' | 'until' | 'seen' | 'mine'>[]; unseen: number }[]; there: Story[] }
export const rowOf = ({ rings, there }: Row): StoryRing[] => filled(rings.map((r) => ({ ...r, stories: r.stories.map((s): Story => ({ ...s, author: r.author, body: NONE, wait: true })) })), there)
const NONE: Story['body'] = { kind: 'attach', attach: { ref: { kind: 'lap', postId: '' }, gone: true } }
/** With what came of them; of `asked` those that did not are there no longer, and say so. */
export function filled(rings: readonly StoryRing[], came: readonly Story[], asked: readonly string[] = []): StoryRing[] {
  const by = new Map(came.map((s) => [s.id, s]))
  return rings.map((r) => ({ ...r, stories: r.stories.map((s) => { const x = s.wait && by.get(s.id); return x ? { ...x, ...(s.seen ? { seen: true } : {}) } : s.wait && asked.includes(s.id) ? { ...s, wait: false } : s }) }))
}
