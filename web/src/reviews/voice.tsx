// "Answer by voice" on a review: over which two laps (WEB-268). Asked for by the press: most write, and what the page brings has no room to spare.
import { lapTime } from '../app/format'
import type { ReviewRequest } from '../community/types'
import { Icon } from '../kit/Icon'
import { SheetRow, openSheet } from '../kit/Sheet'
import type { LapPost } from '../social/contracts'
import { talkHref } from '../talk/live'

/** `mine`: the answerer's own quickest lap there. */
export function talkOver(q: ReviewRequest, mine: LapPost | null): void {
  // Neither a lap that was asked about beside it nor one of one's own: the studio finds one.
  const go = (vs?: string) => { location.hash = talkHref([...(vs ? [vs] : []), q.lap.id], { to: 'review', id: q.id, lap: q.lap.id }) }
  if (!q.vs || !mine || mine.id === q.vs.id) return go(q.vs?.id ?? mine?.id)
  void openSheet({ title: 'Talk over their lap' }, (close) => <>{([[q.vs!, `Against ${q.vs!.author.name}`], [mine, 'Against your lap']] as const).map(([p, title]) => <SheetRow key={p.id} icon={<Icon name="square-split-horizontal" />} title={title} line={lapTime(p.lapTimeS)} onClick={() => { close(); go(p.id) }} />)}</>)
}
