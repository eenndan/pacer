// Stands in for src/community/api/analyses.ts in the online build: what the server answers is asked of it, the rest is the page's own.
import type * as own from '../../src/community/api/analyses'
import { ask } from '../wire'

export * from '../../src/community/api/analyses'
const q = <K extends keyof typeof own>(name: K) => ((...args: unknown[]) => ask(`community/analyses/${name}`, args)) as unknown as (typeof own)[K]
export const analysis = q('analysis')
export const analyses = q('analyses')
export const postAnalysis = q('postAnalysis')
export const editAnalysis = q('editAnalysis')
export const removeAnalysis = q('removeAnalysis')
export const likeAnalysis = q('likeAnalysis')
export const answersTo = q('answersTo')
export const analysisComments = q('analysisComments')
export const commentAnalysis = q('commentAnalysis')
