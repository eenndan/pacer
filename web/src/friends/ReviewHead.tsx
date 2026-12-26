// Over the studio when the laps are talked about rather than raced (WEB-287): two friends' laps with none of one's own, whoever opened them being asked
// what they see; or laps that came from somebody who drove none of them.
import { useLive } from '../community/use'
import { withOwn } from '../community/reader'
import type { Studio } from '../compare/store'
import { useStudio } from '../compare/store'
import { post } from '../compare/attachOf'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import type { User } from '../social/contracts'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import Asked from './Asked'
import { dayOf } from './bits'
import { LETTERS, letterOf, writerOf, type KeptLetter } from './letters'
import { and, friendsIn } from './names'
import { TALKS, othersIn, talksOver, type KeptTalk } from './talks'

export interface Said { k: KeptLetter; by: User; guest: boolean }
/** The last letter about these laps from somebody who drove none of them. */
async function said(all: readonly string[]): Promise<Said | null> {
  const r = await withOwn(), k = (await Promise.all(all.map(letterOf))).flatMap((x) => (x?.from ? x : [])).sort((a, b) => b.at - a.at)[0], by = k && writerOf(r, k)
  return k && by ? { k, by, guest: !r.person(by.id) } : null
}
/** Null: these laps are raced, or it is not known yet. */
export function useReview(st: Studio): { got: Said | null } | null {
  const slots = useStudio(st, (s) => s.slots), ids = slots.flatMap((x) => (x.local ? [] : x.key)), some = slots.some((x) => x.post.source)
  const got = useLive(async () => (some ? said(ids) : null), [ids.join(' ')], [LETTERS]).data
  return got || (!slots.some((x) => x.post.mine) && friendsIn(slots.map((x) => x.post)).length > 1) ? { got } : null
}
/** The last talk about these laps, and who reads. */
const useTalk = (st: Studio): { k: KeptTalk; me: Pick<User, 'handle' | 'name'> } | null => {
  const slots = useStudio(st, (s) => s.slots)
  return useLive(async () => { const [k] = await talksOver(slots.map((x) => x.post)); return k ? { k, me: (await withOwn()).me ?? { handle: '', name: '' } } : null }, [slots.map((x) => x.key).join(' ')], [TALKS]).data
}
export function TalkLink({ st }: { st: Studio }) {
  const talk = useTalk(st)
  return talk && talk.k.turns.length > 1 ? <a class="k-btn" href={to.talk(talk.k.talk)}><Icon name="chat-circle" size={20} />The talk so far</a> : null
}
export default function ReviewHead({ st, got }: { st: Studio; got: Said | null }) {
  const slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus), theirs = (slots[focus]?.post.source ? slots[focus] : slots.find((x) => x.post.source))?.post, own = slots.some((x) => x.post.mine), friends = friendsIn(slots.map((x) => x.post)), k = got?.k, talk = useTalk(st)
  if (!theirs) return null
  const whom = got && talk ? and([...(own ? ['you'] : []), ...othersIn(talk.k, talk.me).filter((p) => p.name !== got.by.name).map((p) => p.name)]) : ''
  const answer = (e: MouseEvent) => { const from = e.currentTarget as HTMLElement; void import('./SendFriend').then((m) => m.sendSlots(from, slots, focus, theirs, got ? talk?.k : null)).catch((x) => toast(lineOf(x), { bad: true })) }
  return (
    <header class="fh">
      {got ? <a class="fh-face" href={got.guest ? undefined : to.user(got.by.handle)} aria-label={got.by.name}><Avatar user={got.by} size={48} ring="new" /></a>
        : <span class="fh-faces">{friends.slice(0, 3).map((u) => <a key={u.id} href={to.user(u.handle)} aria-label={u.name}><Avatar user={u} size={44} /></a>)}</span>}
      <div class="fh-says">
        <h1>{got ? `${got.by.name} ${k!.analysis ? 'reviewed' : 'sent you'} these laps` : `${and(friends.map((u) => u.name))} sent you their laps`}</h1>
        {k?.note ? <p class="fh-note">{k.note}</p> : null}
        <Asked laps={slots.map((x) => x.post)} />
        <p class="k-meta">{got ? 'From a file' : 'From files'}{whom ? ` · for ${whom}` : ''}{k?.drivenOn ? ` · driven ${dayOf(k.drivenOn)}` : ''}</p>
      </div>
      <div class="fh-do">
        <TalkLink st={st} />
        {k?.analysis ? <a class="k-btn primary" href={to.analysis(`file-${k.post}`)}><Icon name={k.analysis.talk ? 'microphone' : 'chart-line'} size={20} />{got!.by.name}'s {k.analysis.talk ? 'talk' : 'notes'}</a> : null}
        {got ? null : <button type="button" class="k-btn primary" onClick={() => post(st)}><Icon name="pencil-simple" size={20} />Review these laps</button>}
        {own ? <button type="button" class={`k-btn ${k?.analysis ? '' : 'primary'}`} onClick={answer}><Icon name="arrows-left-right" size={20} />Answer with my lap</button> : <button type="button" class="k-btn" onClick={() => dispatchEvent(new Event('pacer:add'))}><Icon name="video-camera" size={20} />Add my video</button>}
      </div>
    </header>
  )
}
