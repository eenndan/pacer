// A lap in the mixed feed: the card there is (social/Card.tsx), until Home has its own.
import { LapCard } from '../../social/Card'
import type { CardProps } from '../timeline'

const nothing = () => {}
export default function LapItem({ item, i, n }: CardProps<'lap'>) {
  return <LapCard post={item.post} i={i} n={n} preview={null} onPreview={nothing} onFail={nothing} />
}
