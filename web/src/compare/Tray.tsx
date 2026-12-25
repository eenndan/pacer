// The laps on the table (WEB-212): one to four, the reference first. A press opens what can be done with one; dragged onto the first it is the reference.
import { isLevel, lapLevel } from './level'
import { gap } from '../app/format'
import { action, openSend } from '../community/actions'
import type { Attach } from '../community/types'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { SheetRow, openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { openTalk } from '../talk/live'
import { composeHref } from '../analyses/compose'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { useState } from 'preact/hooks'
import { apart, said } from '../social/setup'
import { canLink } from './address'
import { sendWord } from '../friends/names'
import { nameIn, nameOf } from './CompareStage'
import { copyLink } from './CopyLink'
import { openPicker } from './Picker'
import { type Studio, useStudio } from './store'
import { MAX_LAPS } from './types'
import './Tray.css'

const act = (st: Studio, id: string, from: HTMLElement): void => { const w = attachOf(st); if (w) void Promise.resolve(action(id)?.run(w, from)).catch((x) => toast(lineOf(x), { bad: true })) }
function menu(st: Studio, i: number): void {
  const x = st.s.slots[i]!, { post } = x, name = nameOf(post), icon = (n: Parameters<typeof Icon>[0]['name']) => <Icon name={n} size={22} />
  void openSheet({ title: `${name}, ${post.track.name}` }, (close) => {
    const row = (n: Parameters<typeof Icon>[0]['name'], title: string, run: () => void, on = false) => <SheetRow icon={icon(n)} title={title} on={on} onClick={() => { close(); run() }} />
    return <>
      {i ? row('push-pin', 'Make it the reference', () => st.refer(i)) : null}
      {i && i !== st.s.focus ? row('chart-line', 'Losses and video of this lap', () => st.look(i)) : null}
      {x.local ? null : <SheetRow icon={icon('arrow-right')} title="Open the lap" href={to.lap(post.id)} />}
      {row('swap', 'Replace it', () => openPicker(st, i))}
      {i && i === st.s.focus && attachOf(st) && !st.s.slots.some((y) => y.post.source) ? row('lightning', 'Challenge to a duel', () => act(st, 'duel', document.body)) : null}
      {st.s.slots.length > 1 ? row('trash', 'Take it out', () => st.remove(i)) : null}
    </>
  })
}

/** The comparison as it is sent, posted or asked about; null while one of the two was never shared. */
export function attachOf(st: Studio): Attach | null {
  const { slots, focus, part, answer } = st.s, a = slots[focus], b = slots[0], p = part === null ? null : answer?.parts[part]
  if (!a || !b || !focus || a.local || b.local) return null
  const m = b.post.trace.lengthM
  return { kind: 'compare', a: a.key, b: b.key, ...(p ? { at: { atM: Math.round(p.from * m), toM: Math.round(p.to * m) } } : {}) }
}
/** To the composer (WEB-222), with the corner that is chosen here. */
export function post(st: Studio, instead = false): void {
  const w = attachOf(st)
  if (w?.kind !== 'compare') return
  const href = composeHref({ a: w.a, b: w.b, ...w.at })
  if (instead) location.replace(href)
  else location.hash = href
}
/** What the reference and the lap in focus were driven with, as their drivers typed it, and what is different (WEB-283). Nothing where neither said anything. */
function Setups(props: { st: Studio }) {
  const { st } = props, [open, set] = useState(false), slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus), ref = slots[0]!, own = focus ? slots[focus] : undefined
  if (![ref, own].some((x) => x && said(x.post.setup).length)) return null
  const what = (i: number) => { const x = slots[i]!, all = said(x.post.setup); return <span class="cs-with" role="group" aria-label={nameIn(slots, x, own)}><i class="cs-dot" data-slot={i} aria-hidden="true">{i + 1}</i><span>{all.length ? all.join(' · ') : 'Setup not said'}</span></span> }
  const far = own ? apart(own.post.setup, ref.post.setup) : []
  return <div class="cs-setup" role="group" aria-label="What they were driven with" data-open={open || undefined}><button type="button" class="k-chip cs-kit" aria-expanded={open} onClick={() => set(!open)}>Kart, tyres, weight<Icon name={open ? 'caret-up' : 'caret-down'} size={14} /></button>{what(0)}{own ? what(focus) : null}{far.length ? <span class="cs-far" role="group" aria-label="Beside the reference">{far.map((x) => <b key={x}>{x}</b>)}</span> : null}</div>
}
export function Tray(props: { st: Studio }) {
  const { st } = props, slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus)
  const drop = (e: DragEvent) => { e.preventDefault(); const i = Number(e.dataTransfer?.getData('text/pacer-slot')); if (i) st.refer(i) }
  return (<>
    <div class="cs-tray" data-n={slots.length} role="group" aria-label="The laps compared">
      <h1 class="soc-sr" tabIndex={-1}>{`Compare: ${slots.map((x) => nameIn(slots, x, slots[focus])).join(', ')}`}</h1>
      {slots.map((x, i) => {
        const d = st.gapOf(i), { post } = x, odd = i && !x.local && post.vehicleClass !== slots[0]!.post.vehicleClass
        return (
          <div key={x.key} class="cs-lap" data-slot={i} data-focus={(i && i === focus) || undefined} draggable={i > 0} onDragStart={(e) => e.dataTransfer?.setData('text/pacer-slot', String(i))} onDragOver={i ? undefined : (e) => e.preventDefault()} onDrop={i ? undefined : drop}>
            <button type="button" class="cs-lap-go" onClick={() => menu(st, i)}>
            <span class="cs-face"><Avatar user={post.author} size={36} /><i class="cs-dot" data-slot={i}>{i + 1}</i></span>
            <span class="who"><b>{nameOf(post)}</b><small>{i ? (x.failed ? 'Did not load' : x.local ? post.caption : odd ? post.vehicleClass : post.conditions !== slots[0]!.post.conditions ? post.conditions : 'Lap') : x.local ? `${post.caption}, reference` : 'Reference'}</small></span>
            <span class="fig"><LapTime s={post.lapTimeS} />{i ? <small data-is={isLevel(d, lapLevel(post, slots[0]!.post)) ? 'level' : d < 0 ? 'gain' : 'loss'}>{gap(d)}</small> : null}</span>
            </button>
            {i ? <button type="button" class="cs-ref" aria-label={`Make ${nameOf(post)} the reference`} title="Make it the reference" onClick={() => st.refer(i)}><Icon name="push-pin" size={18} /></button> : null}
          </div>
        )
      })}
      {slots.length < MAX_LAPS ? <button type="button" class="cs-add" aria-label="Add a lap" onClick={() => openPicker(st)}><Icon name="plus" size={20} /><span>{slots.length > 1 ? 'Add' : 'Add a lap'}</span></button> : null}
      {slots.length > 1 && canLink(st) ? <button type="button" class="k-icon-btn cs-link" aria-label="Copy a link to this view" title="Copy a link to this view" onClick={() => void copyLink(st)}><Icon name="link-simple" size={22} /></button> : null}
    </div>
    <Setups st={st} />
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
export function Share(props: { st: Studio }) {
  const { st } = props, slots = useStudio(st, (s) => s.slots)
  useStudio(st, (s) => s.focus)
  if (slots.length < 2) return null
  const what = attachOf(st), own = st.s.slots[st.s.focus]
  const file = slots.some((x) => x.post.source), friend = (e: MouseEvent) => { const from = e.currentTarget as HTMLElement; void import('../friends/SendFriend').then((m) => m.sendSlots(from, slots, st.s.focus)).catch((x) => toast(lineOf(x), { bad: true })) }
  const clip = <button type="button" class={what ? 'k-icon-btn' : 'k-btn'} aria-label="Save a clip" title="Save a clip" onClick={(e) => saveClip(st, e.currentTarget)}><Icon name="film-slate" size={what ? 22 : 20} />{what ? null : 'Save a clip'}</button>
  const talk = <button type="button" class="k-icon-btn" aria-label="Talk over it" title="Talk over it" onClick={() => openTalk(st)}><Icon name="microphone" size={22} /></button>
  if (!what) return slots.some((x) => x.post.mine) && !file ? <div class="cs-share"><button type="button" class="k-btn" onClick={friend}><Icon name="file-arrow-up" size={20} />Send to a friend</button>{talk}{clip}</div> : <div class="cs-share">{talk}{clip}</div>
  // Friends' laps and none of mine: what is said of them goes back to them (WEB-287).
  const back = file && !slots.some((x) => x.post.mine)
  return (
    <div class="cs-share">
      {back ? null : <button type="button" class={`k-btn ${file ? '' : 'primary'}`} onClick={() => post(st)}><Icon name="chart-line" size={20} />{file ? 'Write notes' : 'Post analysis'}</button>}
      {back ? <button type="button" class="k-btn" onClick={friend}><Icon name="file-arrow-up" size={20} />{sendWord(slots.map((x) => x.post))}</button> : <button type="button" class="k-btn" title="Send" onClick={(e) => { const w = attachOf(st); if (w) void openSend(w, e.currentTarget) }}><Icon name="paper-plane-tilt" size={20} />Send</button>}
      {talk}
      {clip}
      {own?.post.mine ? <button type="button" class="k-icon-btn" aria-label="Ask for a review" title="Ask for a review" onClick={(e) => act(st, 'review', e.currentTarget)}><Icon name="chat-circle-dots" size={22} /></button> : null}
    </div>
  )
}
