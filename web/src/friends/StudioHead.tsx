// Over the studio when a lap on the table came from a friend (WEB-229): who sent it, their words, and the way to answer.
import { useLive } from '../community/use'
import type { Studio } from '../compare/store'
import { useStudio } from '../compare/store'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { LETTERS, letterOf } from './letters'
import './studioHead.css'

const dayWord = (d: string): string => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(`${d}T00:00:00Z`))
export default function StudioHead({ st }: { st: Studio }) {
  const slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus), theirs = (slots[focus]?.post.source ? slots[focus] : slots.find((x) => x.post.source))?.post, own = slots.some((x) => x.post.mine)
  const k = useLive(async () => (theirs ? letterOf(theirs.id) : null), [theirs?.id], [LETTERS]).data
  if (!theirs) return null
  const { author } = theirs, answer = (e: MouseEvent) => { const from = e.currentTarget as HTMLElement; void import('./SendFriend').then((m) => m.sendSlots(from, slots, focus, theirs)).catch((x) => toast(lineOf(x), { bad: true })) }
  return (
    <header class="fh">
      <a class="fh-face" href={to.user(author.handle)} aria-label={author.name}><Avatar user={author} size={48} ring="new" /></a>
      <div class="fh-says">
        <h1>{author.name} {k?.answers && slots.some((x) => x.key === k.answers) ? 'answered your lap' : 'sent you this lap'}</h1>
        {k?.note ? <p class="fh-note">{k.note}</p> : null}
        <p class="k-meta">From a file{k?.drivenOn ? ` · driven ${dayWord(k.drivenOn)}` : ''}{own ? '' : ` · you have no lap at ${theirs.track.name} yet`}</p>
      </div>
      <div class="fh-do">
        {k?.analysis ? <a class="k-btn" href={to.analysis(`file-${theirs.id}`)}><Icon name={k.analysis.talk ? 'microphone' : 'chart-line'} size={20} />{author.name}'s {k.analysis.talk ? 'talk' : 'notes'}</a> : null}
        {own ? <button type="button" class="k-btn primary" onClick={answer}><Icon name="arrows-left-right" size={20} />Answer with my lap</button>
          : <button type="button" class="k-btn primary" onClick={() => dispatchEvent(new Event('pacer:add'))}><Icon name="video-camera" size={20} />Add my video</button>}
      </div>
    </header>
  )
}
