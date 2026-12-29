// What to compare a lap with, wherever nobody else has one (WEB-229): real laps, each one press from the studio, and the way to get a friend in.
import { lapLevel, ownLevel } from '../compare/level'
import type { ComponentChildren } from 'preact'
import type { Slot } from '../compare/store'
import { slotOf } from '../compare/storeLaps'
import { Avatar } from '../kit/Avatar'
import { Icon, type IconName } from '../kit/Icon'
import { Skeleton } from '../kit/controls'
import { Apart, LapTime } from '../kit/marks'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { chooseLapFile } from '../social/openFile'
import { to } from '../social/routes'
import { lineOf, useAsync } from '../social/ui'
import { alone, choicesFor, myLatest, type Choice, type ChoiceKind } from './choose'
import './choices.css'

const ICON: Record<Exclude<ChoiceKind, 'friend'>, IconName> = { best: 'trophy', second: 'trophy', previous: 'arrow-counter-clockwise', usual: 'rows', day: 'clock' }
/** The quicker one is the reference, and mine is the one looked at. */
export const hrefTo = (x: Slot, c: Slot): string => (c.post.lapTimeS <= x.post.lapTimeS || !c.post.mine ? to.compare(c.key, x.key) : to.compare(x.key, c.key))

export function FriendIn(props: { of?: string; line?: string }) {
  const send = (e: MouseEvent) => { const from = e.currentTarget as HTMLElement; void import('./SendFriend').then((m) => m.sendKey(from, props.of!)).catch((x) => toast(lineOf(x), { bad: true })) }
  return (
    <div class="fc-in"><p><b>Race a friend</b><span class="k-meta">{props.line ?? 'Send yours as a file. They drop it on Pacer and send theirs back.'}</span></p>
      <div>{props.of ? <button type="button" class="k-btn small" onClick={send}><Icon name="paper-plane-tilt" size={18} />Send my lap</button> : null}<button type="button" class="k-btn small" onClick={chooseLapFile}><Icon name="folder-open" size={18} />Open a file</button></div></div>
  )
}
export function Rows(props: { of: Slot; all: Choice[]; onGo?: () => void }) {
  return (
    <ul class="fc-rows">{props.all.map((c) => (
      <li key={c.slot.key}><a href={hrefTo(props.of, c.slot)} onClick={props.onGo}>
        <span class="fc-pic">{c.kind === 'friend' ? <Avatar user={c.slot.post.author} size={40} /> : <Icon name={ICON[c.kind]} size={22} />}</span>
        <span class="fc-what"><b>{c.title}</b><small>{c.line}</small></span>
        <span class="fc-fig"><LapTime s={c.slot.post.lapTimeS} /><Apart s={c.slot.post.lapTimeS - props.of.post.lapTimeS} level={c.kind === 'friend' ? lapLevel(props.of.post, c.slot.post) : ownLevel(props.of.post, c.slot.post) || undefined} size="s" title="It against this lap" /></span>
        <Icon name="caret-right" size={18} />
      </a></li>
    ))}</ul>
  )
}
/** `of`: a lap's name in an address; none: my latest. `lone`: only where nobody else has a lap. `few`: no more rows than that. */
export default function Choices(props: { of?: string; lone?: boolean; few?: number; /** The ways to send and to open stand elsewhere on the page. */ bare?: boolean; head?: (x: Slot) => ComponentChildren; onGo?: () => void }) {
  const got = useAsync(async () => { const x = props.of ? await slotOf(props.of) : await myLatest(); return x && !(props.lone && !(await alone(x))) ? { x, all: await choicesFor(x) } : 'none' as const }, [props.of], 'still'), d = got.data
  if (!d || d === 'none') return !d && !got.error && !props.lone ? <div class="fc"><Skeleton h={56} /><Skeleton h={56} /></div> : null
  return <section class="fc" onClick={(e) => { if (props.onGo && (e.target as HTMLElement).closest('.fc-in button')) props.onGo() }}>{props.head?.(d.x)}{d.all.length ? <Rows of={d.x} all={d.all.slice(0, props.few)} onGo={props.onGo} /> : null}{props.bare ? null : <FriendIn of={d.x.key} />}</section>
}
export const openChoices = (of: string): Promise<void> => openSheet({ title: 'Compare with' }, (close) => <Choices of={of} onGo={close} />)
