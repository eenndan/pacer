// The laps on the table (WEB-212): one to four, the reference first. A press opens what can be done with one, and of two the other laps at once where it is one of
// a recording here (SRV-73); dragged onto the first it is the reference.
import { clockLevel, isLevel, lapLevel, slotLevel } from './level'
import { gap } from '../app/format'
import { asMe } from '../community/asMe'
import { openSend } from '../community/send'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { soon } from '../kit/soon'
import { toast } from '../kit/toast'
import { openTalk } from '../talk/live'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { useState } from 'preact/hooks'
import { apart, said } from '../social/setupSays'
import { canLink } from './address'
import { attachOf, post } from './attachOf'
import { awaits } from './CompareStage'
import { sendWord } from '../friends/names'
import { mineBy, nameIn, nameOf, ranIn } from './names'
import { copyLink } from './CopyLink'
import { near, openPicker } from './pick'
import { type Studio, useStudio } from './store'
import { MAX_LAPS } from './types'
import './Tray.css'

const failed = (x: unknown): void => void toast(lineOf(x), { bad: true }), actions = soon(() => import('../community/actions')), menu = soon(() => import('./TrayMenu'))
const act = (st: Studio, id: string, from: HTMLElement): void => { const w = attachOf(st); if (w) void actions().then((m) => m.action(id)?.run(w, from)).catch(failed) }
/** What the reference and the lap in focus were driven with, as their drivers typed it, and what is different (WEB-283). Nothing where neither said anything. */
export function Setups(props: { st: Studio }) {
  const { st } = props, [open, set] = useState(false), slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus), ref = slots[0]!, own = focus ? slots[focus] : undefined
  if (![ref, own].some((x) => x && said(x.post.setup).length)) return null
  const what = (i: number) => { const x = slots[i]!, all = said(x.post.setup); return <span class="cs-with" role="group" aria-label={nameIn(slots, x, own)}><i class="cs-dot" data-slot={i} aria-hidden="true">{i + 1}</i><span>{all.length ? all.join(' · ') : 'Setup not said'}</span></span> }
  const far = own ? apart(own.post.setup, ref.post.setup) : []
  return <div class="cs-setup" role="group" aria-label="What they were driven with" data-open={open || undefined}><button type="button" class="k-chip cs-kit" aria-expanded={open} onClick={() => set(!open)}>Kart, tyres, weight<Icon name={open ? 'caret-up' : 'caret-down'} size={14} /></button>{what(0)}{own ? what(focus) : null}{far.length ? <span class="cs-far" role="group" aria-label="Beside the reference">{far.map((x) => <b key={x}>{x}</b>)}</span> : null}</div>
}
export function Tray(props: { st: Studio; /** A phone's: the setups stand elsewhere. */ bare?: boolean }) {
  const { st } = props, answer = useStudio(st, (s) => s.answer), slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus)
  const drop = (e: DragEvent) => { e.preventDefault(); const i = Number(e.dataTransfer?.getData('text/pacer-slot')); if (i) st.refer(i) }
  return (<>
    <div class="cs-tray" data-n={slots.length} data-runs={slots.every((x) => ranIn(slots, x)) || undefined} role="group" aria-label="The laps compared">
      {slots.some((x) => x.key.startsWith('open-')) ? <a class={props.bare ? 'k-icon-btn cs-back' : 'cs-add'} href="#/analyse" aria-label="Back to the recording"><Icon name="arrow-left" size={props.bare ? 24 : 20} />{props.bare ? null : <span>Recording</span>}</a> : null}
      <h1 class="soc-sr" tabIndex={-1}>{`Compare: ${slots.map((x) => nameIn(slots, x, slots[focus])).join(', ')}`}</h1>
      {slots.map((x, i) => {
        const d = st.gapOf(i), { post } = x, ran = ranIn(slots, x), mine = mineBy(slots, x) || ran, name = ran ? post.caption : x.local ? nameIn(slots, x) : nameOf(post), odd = i && !x.local && post.vehicleClass !== slots[0]!.post.vehicleClass
        return (
          <div key={x.key} class="cs-lap" data-slot={i} data-focus={(i && i === focus) || undefined} draggable={i > 0} onDragStart={(e) => e.dataTransfer?.setData('text/pacer-slot', String(i))} onDragOver={i ? undefined : (e) => e.preventDefault()} onDrop={i ? undefined : drop}>
            <button type="button" class="cs-lap-go" {...(x.local && slots.length < 3 ? near : menu.near)} onClick={() => (x.local && slots.length < 3 ? openPicker(st, i) : void menu().then((m) => m.menu(st, i, act)).catch(failed))}>
            <span class="cs-face"><Avatar user={post.author} size={36} /><i class="cs-dot" data-slot={i}>{i + 1}</i></span>
            <span class="who"><b>{/* A phone has no second line: the day, or of one day the hour, stands beside the name. */}{props.bare && mine ? `${name}, ${mine.split(', ').pop()}` : name}</b><small>{i ? (x.failed ? 'Did not load' : x.local ? (name === 'You' ? post.caption : ['Your lap', mine].filter(Boolean).join(', ')) : [mine, odd ? post.vehicleClass : post.conditions !== slots[0]!.post.conditions ? post.conditions : ''].filter(Boolean).join(', ') || 'Lap') : x.local && name === 'You' ? `${post.caption}, reference` : ['Reference', mine].filter(Boolean).join(', ')}</small></span>
            <span class="fig"><LapTime s={post.lapTimeS} />{i && slots.length > 2 ? <small data-is={isLevel(d, answer ? Math.max(clockLevel(post, slots[0]!.post), slotLevel(answer, 0, i)) : lapLevel(post, slots[0]!.post)) ? 'level' : d < 0 ? 'gain' : 'loss'}>{gap(d)}</small> : null}</span>
            </button>
            {i ? <button type="button" class="cs-ref" aria-label={`Make ${name === 'You' ? 'your lap' : name} the reference`} title="Make it the reference" onClick={() => st.refer(i)}><Icon name="push-pin" size={18} /></button> : null}
          </div>
        )
      })}
      {slots.length < MAX_LAPS ? <button type="button" class="cs-add" aria-label="Add a lap" {...near} onClick={() => openPicker(st)}><Icon name="plus" size={20} /><span>{slots.length > 1 ? 'Add' : 'Add a lap'}</span></button> : null}
      {slots.length > 1 && canLink(st) ? <button type="button" class="k-icon-btn cs-link" aria-label="Copy a link to this view" title="Copy a link to this view" onClick={() => void copyLink(st)}><Icon name="link-simple" size={22} /></button> : null}
    </div>
    {props.bare ? null : <Setups st={st} />}
  </>)
}

/** The two laps that are looked at, as a clip (WEB-238), with the figures that are on the page. */
function saveClip(st: Studio, from: HTMLElement): void {
  const { slots, focus, part, answer } = st.s, a = slots[0], b = slots[focus]
  if (!a || !b || !focus) return
  if (!answer) return void toast('The laps are still being compared')
  if (st.engine?.playing) st.toggle()
  void import('../cards/DuoClip').then((m) => m.duoOf(from, { slots: [a, b], at: [0, focus], answer, part })).catch((x) => toast(lineOf(x), { bad: true }))
}
/** What a comparison is for: telling somebody. */
export function Share(props: { st: Studio; phone?: boolean }) {
  const { st } = props, slots = useStudio(st, (s) => s.slots), pair = useStudio(st, (s) => s.pair)
  useStudio(st, (s) => s.focus)
  if (slots.length < 2) return null
  const what = attachOf(st), own = st.s.slots[st.s.focus]
  const file = slots.some((x) => x.post.source), friend = (e: MouseEvent) => { const from = e.currentTarget as HTMLElement; void import('../friends/SendFriend').then((m) => m.sendSlots(from, slots, st.s.focus)).catch((x) => toast(lineOf(x), { bad: true })) }
  const clip = <button type="button" class="k-icon-btn" aria-label="Save a clip" title="Save a clip" onClick={(e) => saveClip(st, e.currentTarget)}><Icon name="film-slate" size={22} /></button>
  // A computer's player has it in sight itself.
  const photo = props.phone && pair.some((i) => slots[i] && awaits(slots[i]!.post)) ? <button type="button" class="k-icon-btn" aria-label="Save a picture" title="Save a picture" onClick={() => (st.shoot.current ? st.shoot.current() : toast('The films are still loading'))}><Icon name="camera" size={22} /></button> : null
  const talk = <button type="button" class="k-icon-btn" aria-label="Record your voice" title="Record your voice" onClick={() => openTalk(st)}><Icon name="microphone" size={22} /></button>
  if (!what) {
    // Read from this browser: the lap itself is what can be posted yet, by the sheet that the recording has (SRV-82).
    const mine = own?.post.mine && own.local ? own : slots.find((x) => x.post.mine && x.local)
    return <div class="cs-share">
      {mine ? <button type="button" class="k-btn" onClick={(e) => { const from = e.currentTarget; void import('../social/PostSource').then((m) => m.postSlot(mine.key, from)).catch(failed) }}><Icon name="plus-square" size={20} />Post lap {mine.key.split(/[-.]/).pop()}</button> : null}
      {slots.some((x) => x.post.mine) && !file ? <button type="button" class="k-btn" aria-label="Send to a friend" onClick={friend}><Icon name="file-arrow-up" size={20} />{mine ? 'Send' : 'Send to a friend'}</button> : null}
      {talk}{photo}{clip}
    </div>
  }
  // Of one's own lap, whichever is looked at (SRV-97.19).
  const asks = slots.some((x) => x.post.mine && !x.local && !x.post.source)
  const ask = (e: MouseEvent) => void asMe(e.currentTarget as HTMLElement, () => void import('./askOf').then((m) => m.askOf(st)).catch(failed))
  // Friends' laps and none of mine: what is said of them goes back to them (WEB-287).
  const back = file && !slots.some((x) => x.post.mine), best = Math.min(...slots.map((x) => x.post.lapTimeS))
  // Of another's lap that is behind here: to who is ahead there is nothing to teach.
  const pupil = slots.find((x) => !x.post.mine && !x.local && !x.post.source && !x.post.demo && !x.post.commentsFor && x.post.lapTimeS > best)
  return (
    <><div class="cs-share">
      {back ? null : <button type="button" class={`k-btn ${file ? '' : 'primary'}`} onClick={() => post(st)}><Icon name="chart-line" size={20} />{file ? 'Write notes' : 'Post comparison'}</button>}
      {back ? <button type="button" class="k-btn" onClick={friend}><Icon name="file-arrow-up" size={20} />{sendWord(slots.map((x) => x.post))}</button> : <button type="button" class="k-btn" title="Send" onClick={(e) => { const w = attachOf(st); if (w) void openSend(w, e.currentTarget) }}><Icon name="paper-plane-tilt" size={20} />Send</button>}
      {/* With its word where Send is at the top as well: the bubble alone was guessed at by two of two (SRV-104.35). */}
      {asks && props.phone ? <button type="button" class="k-btn" aria-label="Ask for a review" onClick={ask}><Icon name="chat-circle-dots" size={20} />Ask</button> : null}
      {talk}
      {photo}{clip}
      {asks && !props.phone ? <button type="button" class="k-icon-btn" aria-label="Ask for a review" title="Ask for a review" onClick={ask}><Icon name="chat-circle-dots" size={22} /></button> : null}
    </div>
    {/* Whose time is lost here is another's: all three coaches pressed the bubble for it, which asks about a lap of one's own. */}
    {import.meta.env.VITE_ONLINE && pupil ? <a class="k-btn cs-review" href={to.review(`lap:${pupil.key}`)}><Icon name="eye" size={20} />Review {pupil.post.author.name.split(' ')[0]}’s lap</a> : null}
    </>
  )
}
