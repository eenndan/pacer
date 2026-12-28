// The answers to a comparison, under it: most have none, and what the page brings has no room to spare.
import type { Analysis } from '../community/types'
import { AnalysisRow } from './List'

export default function Answers({ all }: { all: readonly Analysis[] }) { return <>{all.map((y) => <AnalysisRow key={y.id} of={y} />)}</> }
