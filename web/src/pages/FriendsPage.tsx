// Friends' laps out of files (WEB-229): all of them, and the board of a track.
import Board from '../friends/Board'
import Shelf from '../friends/Shelf'
import type { PageProps } from './index'

export default function FriendsPage({ args: [track] }: PageProps) {
  return <div class="k-page fb-page">{track ? <Board trackId={track} /> : <Shelf page />}</div>
}
