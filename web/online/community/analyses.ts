// Stands in for src/community/api/analyses.ts in the online build: what the server answers is asked of it, the rest is the page's own.
import { answersOf } from '../../src/analyses/compose'
import { ANALYSES } from '../../src/community/api/analyses'
import type * as own from '../../src/community/api/analyses'
import { touch } from '../../src/community/store'
import { api } from '../../src/social/api'
import { lend } from '../laid'
import { ask } from '../wire'

export * from '../../src/community/api/analyses'
const q = <K extends keyof typeof own>(name: K) => ((...args: unknown[]) => ask(`community/analyses/${name}`, args)) as unknown as (typeof own)[K]
/** This page's lists ask again at once; the others' hear of it from the server. */
const w = <K extends keyof typeof own>(name: K) => ((...args: unknown[]) => ask(`community/analyses/${name}`, args).then((v) => { touch(...ANALYSES); return v })) as unknown as (typeof own)[K]
export const analysis = q('analysis')
/** `keep` is a function, which cannot be sent. One caller has one (news/analyses.news.ts), and means by it others' comparisons with a lap of the reader's. */
export const analyses: typeof own.analyses = ({ keep, ...of } = {}, cursor) => ask('community/analyses/analyses', [keep ? { ...of, aboutMe: true } : of, cursor])
const post = w('postAnalysis')
export const postAnalysis: typeof own.postAnalysis = async (d) => { const x = await post(d); lend(d.b, d.a); return x }
export const editAnalysis = w('editAnalysis')
export const removeAnalysis = w('removeAnalysis')
export const likeAnalysis = w('likeAnalysis')
export const answersTo = q('answersTo')
export const analysisComments = q('analysisComments')
export const commentAnalysis = w('commentAnalysis')
export const unsayAnalysis = w('unsayAnalysis')
// The page's own two that go by the functions above.
export const wroteOf: typeof own.wroteOf = async () => {
  const me = await api.me(), out = new Set<string>()
  for (let c: string | null = null, n = 0; me && n < 6; n++) { const p = await analyses({ handle: me.handle }, c); for (const x of p.items) out.add(x.a.id).add(x.b.id); if (!(c = p.next)) break }
  return out
}
export const answerWith: typeof own.answerWith = async (id) => { const x = await analysis(id); return answersOf(x, await api.myLaps(x.a.track.id)) }
