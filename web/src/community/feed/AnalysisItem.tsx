// A published comparison in the feed: analyses/FeedCard.tsx draws it.
import { AnalysisCard } from '../../analyses/FeedCard'
import type { CardProps } from '../timeline'

export default ({ item, i, n }: CardProps<'analysis'>) => <AnalysisCard of={item.analysis} i={i} n={n} />
