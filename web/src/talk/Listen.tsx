// A talk over two laps by their ids (WEB-268): the laps are fetched, then it is given. `given`: laps of a recording, in no post yet.
import { Seat } from '../analyses/seat'
import { usePair, type Pair } from '../analyses/usePair'
import { GoesBy } from '../compare/GoesBy'
import type { Talk } from './clock'
import { Replay } from './Replay'

export interface Heard { a: string; b: string; /** The post it is in. */ of?: string; talk: Talk; sound: () => Promise<Blob | null>; given?: () => Promise<Omit<Pair, 'sides'>>; /** It begins by itself: the press was on what stood here before. */ auto?: boolean; /** Where the first of the two lay on the table (SRV-104). */ seat?: number; onClose?: () => void }
export default function Listen(props: Heard) {
  const { talk } = props, { pair, error } = usePair(props.a, props.b, props.given, props.of)
  if (pair) return <Seat.Provider value={props.seat ?? 1}><div class="tk-seat" data-seat={props.seat}><Replay pair={pair} talk={talk} sound={props.sound} auto={props.auto} onClose={props.onClose} /></div><GoesBy laps={pair.cmp.laps} /></Seat.Provider>
  return error ? <div class="tk-lost"><p role="alert">{error}</p>{talk.words ? <p>{talk.words}</p> : null}</div> : <div class="tk-wait" role="status" aria-label="Loading the laps" />
}
