// What was done in one's name in the last week, from whichever device (SRV-101, web/docs/walks/2026-12-29-lost-phone.md): two of two whose phone was gone knew of the one word that somebody had answered, and looked
// through four pages for the rest.
import { Skeleton } from '../src/kit/controls'
import { Icon, type IconName } from '../src/kit/Icon'
import { openSheet } from '../src/kit/Sheet'
import { when } from '../src/kit/time'
import { to } from '../src/social/routes'
import { Failed, useAsync } from '../src/social/ui'
import { type Done, lately } from './account'
import './since.css'

const LOOK: Record<Done['what'], [IconName, (d: Done) => string, (id: string) => string]> = {
  message: ['paper-plane-tilt', (d) => `Wrote to ${d.whom ?? 'somebody'}`, to.messages], comment: ['chat-circle', (d) => d.whom ? `Commented on a lap of ${d.whom}` : 'Commented on a lap', to.lap], lap: ['flag-checkered', (d) => `Posted a lap at ${d.whom}`, to.lap],
  follow: ['users', (d) => `Followed ${d.whom}`, to.user], club: ['users', (d) => `Joined ${d.whom}`, (id) => to.club(id)], analysis: ['square-split-horizontal', (d) => `Posted a comparison: ${d.whom}`, to.analysis],
}
export const openLately = (): Promise<void> => openSheet({ title: 'Done in your name' }, (close) => <Lately close={close} />)
function Lately(props: { close: () => void }) {
  const d = useAsync(lately, [], 'still')
  if (d.error) return <Failed line={d.error} retry={d.retry} />
  if (!d.data) return <><Skeleton h={48} /><Skeleton h={48} /></>
  return (
    <div class="sc sc-in">
      <p class="k-meta">{d.data.length ? `${d.data.length > 19 ? 'The newest of' : 'Of'} the last seven days, from any device: messages, comments, laps, follows, clubs, comparisons. What was not you: open it, and take it back there. Not in it: likes, stories, and words in a club, a duel or a review.` : 'No message, comment, lap, follow, club or comparison in the last seven days, from any device. Likes, stories, and words in a club, a duel or a review would not be in it.'}</p>
      <ul>{d.data.map((x) => { const [icon, says, at] = LOOK[x.what]; return <li key={`${x.what} ${x.id} ${x.at}`}><a href={at(x.id)} onClick={props.close}><Icon name={icon} size={22} /><span><b>{says(x)}</b>{x.text ? <>: <q>{x.text}</q></> : null}<time dateTime={new Date(x.at).toISOString()}>{when(x.at)}</time></span></a></li> })}</ul>
    </div>
  )
}
