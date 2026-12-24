// Over the studio when a lap on the table came from a friend (WEB-229): who sent it, their words, and the way to answer.
import { useLive } from '../community/use'
import type { Studio } from '../compare/store'
import { useStudio } from '../compare/store'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { post } from '../compare/Tray'
import { reader } from '../community/reader'
import type { User } from '../social/contracts'
import { LETTERS, letterOf, writerOf, type KeptLetter } from './letters'
import { and, friendsIn } from './names'
import { TALKS, othersIn, talksOver, type KeptTalk } from './talks'
import './studioHead.css'

const dayWord = (d: string): string => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(`${d}T00:00:00Z`))
/** The letter that says most of these laps: one from somebody who drove none of them, else the one of the lap looked at. */
async function said(theirs: string, all: readonly string[]): Promise<{ k: KeptLetter; by: User; guest: boolean } | null> {
  const r = await reader(), some = (await Promise.all(all.map(letterOf))).flatMap((k) => k ?? []), k = some.filter((x) => x.from).sort((a, b) => b.at - a.at)[0] ?? some.find((x) => x.post === theirs), by = k && writerOf(r, k)
  return k && by ? { k, by, guest: !r.person(by.id) } : null
}
export default function StudioHead({ st }: { st: Studio }) {
  const slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus), theirs = (slots[focus]?.post.source ? slots[focus] : slots.find((x) => x.post.source))?.post, own = slots.some((x) => x.post.mine), ids = slots.flatMap((x) => (x.local ? [] : x.key))
  const talk = useLive(async (): Promise<{ k: KeptTalk; me: User | null } | null> => { const [k] = await talksOver(slots.map((x) => x.post)); return k ? { k, me: (await reader()).me } : null }, [ids.join(' ')], [TALKS]).data, got = useLive(async () => (theirs ? said(theirs.id, ids) : null), [theirs?.id, ids.join(' ')], [LETTERS]).data, k = got?.k
  if (!theirs) return null
  // Two friends' laps and none of mine: whoever opened them is asked what they see, not to race (WEB-287).
  const friends = friendsIn(slots.map((x) => x.post)), coach = !own && friends.length > 1 && !k?.from, { author } = coach || !got ? theirs : { author: got.by }
  const bad = (x: unknown) => toast(lineOf(x), { bad: true }), answer = (e: MouseEvent) => { const from = e.currentTarget as HTMLElement; void import('./SendFriend').then((m) => m.sendSlots(from, slots, focus, theirs, k?.from ? talk?.k : null)).catch(bad) }
  const what = k?.answers && slots.some((x) => x.key === k.answers) && !k.from ? 'answered your lap' : k?.from ? (k.analysis ? 'reviewed these laps' : 'sent you these laps') : 'sent you this lap'
  return (
    <header class="fh">
      {coach ? <span class="fh-faces">{friends.slice(0, 3).map((u) => <a key={u.id} href={to.user(u.handle)} aria-label={u.name}><Avatar user={u} size={44} /></a>)}</span> : <a class="fh-face" href={got?.guest ? undefined : to.user(author.handle)} aria-label={author.name}><Avatar user={author} size={48} ring="new" /></a>}
      <div class="fh-says">
        <h1>{coach ? `${and(friends.map((u) => u.name))} sent you their laps` : `${author.name} ${what}`}</h1>
        {k?.note && !coach ? <p class="fh-note">{k.note}</p> : null}
        <p class="k-meta">{coach ? 'From files' : 'From a file'}{k?.drivenOn && !coach ? ` · driven ${dayWord(k.drivenOn)}` : ''}{k?.from && talk ? ` · for ${and(othersIn(talk.k, talk.me ?? { handle: '', name: '' }).filter((p) => p.name !== k.from!.name).map((p) => p.name).concat(own ? 'you' : []))}` : ''}{own || coach ? '' : ` · you have no lap at ${theirs.track.name} yet`}</p>
      </div>
      <div class="fh-do">
        {talk && talk.k.turns.length > 1 ? <a class="k-btn" href={to.talk(talk.k.talk)}><Icon name="chat-circle" size={20} />The talk so far</a> : null}
        {k?.analysis ? <a class={`k-btn ${k.from ? 'primary' : ''}`} href={to.analysis(`file-${k.post}`)}><Icon name={k.analysis.talk ? 'microphone' : 'chart-line'} size={20} />{author.name}'s {k.analysis.talk ? 'talk' : 'notes'}</a> : null}
        {coach ? <button type="button" class="k-btn primary" onClick={() => post(st)}><Icon name="pencil-simple" size={20} />Review these laps</button>
          : own ? <button type="button" class={`k-btn ${k?.from && k.analysis ? '' : 'primary'}`} onClick={answer}><Icon name="arrows-left-right" size={20} />Answer with my lap</button> : null}
        {own ? null : <button type="button" class={`k-btn ${coach || k?.analysis ? '' : 'primary'}`} onClick={() => dispatchEvent(new Event('pacer:add'))}><Icon name="video-camera" size={20} />Add my video</button>}
      </div>
    </header>
  )
}
