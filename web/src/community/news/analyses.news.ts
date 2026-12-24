import { analyses } from '../api/analyses'
import type { News } from '../news'

/** A comparison with a lap of the user's, by somebody else. */
export default (async (r) => (await analyses({ keep: (a, b, author) => author.id !== r.id && (a.author.id === r.id || b.author.id === r.id) })).items.map((x) => ({
  id: `analysis:${x.id}`, kind: 'analysis' as const, at: x.createdAt, who: x.author, text: x.title, open: { kind: 'analysis' as const, id: x.id }, ...(x.sample ? { sample: true } : {}) }))) satisfies News
