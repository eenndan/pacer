// What has a row of its own among Home's laps (WEB-330): for somebody new what this place is, after the second post, and the day's two laps to
// guess about. Its chunk comes with the first of them, after the laps.
import { today, waiting } from '../api/puzzle'
import { Pitch, sharedBefore } from '../../social/Pitch'
import type { Between, OwnProps } from './home'
import { PuzzleCard } from './PuzzleCard'

const Slim = (props: OwnProps) => <article class="fd-card fd-row" tabIndex={-1} aria-posinset={props.i + 1} aria-setsize={props.n} aria-label="What Pacer does"><Pitch slim leave={props.leave} drop={props.drop} /></article>

/** The day's, also after midnight: an answer is not taken away by the next day's question (WEB-331). */
const puzzleOf = (day: number) => (props: OwnProps) => <PuzzleCard {...props} day={day} />

/** From the last row to the first: each is put in where it then stands. Beside a wide window's laps there is room for the first. */
export async function fixed(): Promise<Between[]> {
  const day = today(), [ask, was] = await Promise.all([waiting(day), sharedBefore()])
  return [...(ask ? [{ kind: 'own' as const, id: `puzzle ${day}`, row: 3, Card: puzzleOf(day) }] : []), ...(was || matchMedia('(min-width: 1264px)').matches ? [] : [{ kind: 'own' as const, id: 'pitch', row: 2, Card: Slim }])]
}
