// Which two laps a week's puzzle may be made of, in the order they are tried, and what the sample drivers guessed.
import type { LapPost, User } from '../../social/contracts'
import { dice, pairs } from '../scenes'
import type { PuzzleGuess } from '../types'

export const candidates = (laps: readonly LapPost[], week: number): [LapPost, LapPost][] => {
  const d = dice(`puzzle ${week}`)
  return d.some(pairs(laps), 12).map(([a, b]) => (d() < 0.5 ? [a, b] : [b, a]))
}
/** Most see who is quicker; half of them where. */
export const guessesOf = (people: readonly User[], week: number, right: PuzzleGuess, corners: readonly number[]): PuzzleGuess[] => people.map((u) => {
  const d = dice(`guess ${week} ${u.id}`)
  return { quicker: d() < 0.72 ? right.quicker : right.quicker === 'a' ? 'b' : 'a', corner: d() < 0.5 ? right.corner : d.pick(corners) }
})
