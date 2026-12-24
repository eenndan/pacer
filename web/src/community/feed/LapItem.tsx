// A lap in the mixed feed: Home's own card (social/Card.tsx).
import { LapCard } from '../../social/Card'
import type { CardProps } from '../timeline'

const nothing = () => {}
export default function LapItem({ item, i, n }: CardProps<'lap'>) {
  return <LapCard post={item.post} i={i} n={n} who={null} leave={nothing} />
}
