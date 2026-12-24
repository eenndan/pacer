// 2 Analysis posts (community.md §4.2). Collection: `analyses`, `analysis-likes`, `analysis-talk`.
import type { Analysis, AnalysisDraft, AnalysisEdit, AnalysisQuery, Page } from '../types'
import { soon } from './stub'

export interface AnalysisComment { id: string; analysisId: string; author: import('../types').User; text: string; at: number; atM?: number; mine?: boolean; sample?: boolean }
export const analysis = (_id: string): Promise<Analysis> => soon()
/** Newest first. */
export const analyses = (_q: AnalysisQuery = {}, _cursor?: string | null): Promise<Page<Analysis>> => Promise.resolve({ items: [], next: null })
export const postAnalysis = (_d: AnalysisDraft): Promise<Analysis> => soon()
export const editAnalysis = (_id: string, _change: AnalysisEdit): Promise<Analysis> => soon()
export const removeAnalysis = (_id: string): Promise<void> => soon()
export const likeAnalysis = (_id: string, _on = true): Promise<Pick<Analysis, 'likedByMe' | 'likeCount'>> => soon()
/** Those that answer this one with a lap of their own, oldest first. */
export const answersTo = (_id: string): Promise<Analysis[]> => Promise.resolve([])
export const analysisComments = (_id: string): Promise<AnalysisComment[]> => Promise.resolve([])
export const commentAnalysis = (_id: string, _text: string, _atM?: number, _key?: string): Promise<AnalysisComment> => soon()
