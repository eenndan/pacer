// Over the studio when a lap on the table came from a friend (WEB-229, WEB-288): who sent it, their words, what became of what was noted on their last
// lap, and the one thing that comes next: the reader's own video, an answer, a better answer, or what to tell them.
import { useEffect, useRef } from 'preact/hooks'
import { lapTime } from '../app/format'
import { store as app } from '../app/store'
import { onKept } from '../community/store'
import { useLive } from '../community/use'
import { isLevel, lapLevel } from '../compare/level'
import type { Slot, Studio } from '../compare/store'
import { useStudio } from '../compare/store'
import { myBestBeside } from '../compare/storeLaps'
import { attachOf, post as compose } from '../compare/Tray'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import { addVideoFor, expect } from './awaited'
import Asked from './Asked'
import { Doubtful, NotedLine, bySeconds, dayOf } from './bits'
import { FRIENDS, lapBefore, letterOf, noteAnswered, noteSeen, sentLaps, visits, type FriendLap } from './letters'
import ReviewHead, { TalkLink, useReview } from './ReviewHead'
import './studioHead.css'

const ms = (s: number): number => Math.round(s * 1000)
interface Head { f: FriendLap; /** Their own lap before, on the table too. */ before: FriendLap | null; last: boolean; /** My lap on the table is the one they have. */ settled: boolean; best: Slot | null; theirs: FriendLap[] }
async function headOf(slots: readonly Slot[], focus: number): Promise<Head | null> {
  const all = await sentLaps(), on = slots.flatMap((x) => all.find((f) => f.lap.id === x.key) ?? []), x = all.find((f) => f.lap.id === slots[focus]?.key) ?? on[0]
  if (!x) return null
  // Two of one driver: the newer one is what this is about.
  const same = all.filter((f) => f.lap.author.id === x.lap.author.id && f.lap.track.id === x.lap.track.id), sent = visits(same), pair = sent.filter((f) => on.includes(f)), f = pair.at(-1) ?? x, own = slots.find((s) => s.post.mine)
  const before = pair.length > 1 ? pair.at(-2)! : null, slot = slots.find((s) => s.key === f.lap.id)!, best = await myBestBeside(slot).catch(() => null)
  const answered = f.letter?.answers && slots.find((s) => s.key === f.letter!.answers)
  return { f, before, theirs: same, last: f === sent.at(-1) && before === lapBefore(all, f.lap.id), best, settled: !!own && (!!answered || f.sentMs === ms(own.post.lapTimeS)) }
}
export default function StudioHead({ st }: { st: Studio }) {
  const talked = useReview(st), slots = useStudio(st, (s) => s.slots)
  // The day a lap was driven is in its letter, wherever in the studio the lap came from.
  useEffect(() => { for (const x of slots) if (x.post.source && x.drivenOn === undefined) void letterOf(x.key).then((k) => { if (k?.drivenOn) st.update(x.key, { drivenOn: k.drivenOn }) }, () => {}) }, [slots.map((x) => x.key).join(' ')])
  return talked ? <ReviewHead st={st} got={talked.got} /> : <FriendHead st={st} />
}
function FriendHead({ st }: { st: Studio }) {
  const slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus), open = app.get().session
  const got = useLive(() => headOf(slots, focus), [slots.map((x) => x.key).join(' '), focus], FRIENDS).data, key = got?.f.lap.id, own = slots.find((x) => x.post.mine), wanted = key && !own && !got!.best ? key : null
  // A video dropped here is for this lap, as one that is chosen is.
  useEffect(() => {
    if (!wanted) return
    const on = (e: DragEvent) => { if ([...(e.dataTransfer?.items ?? [])].some((i) => i.kind === 'file')) expect(wanted, got!.f.lap.author.name) }
    addEventListener('drop', on, true)
    return () => removeEventListener('drop', on, true)
  }, [wanted])
  // An answer, or a next lap beside their last, that was looked at waits no longer.
  useEffect(() => { if (got && (got.last && got.before || got.settled && got.f.letter?.answers) && got.f.seen === undefined) void noteSeen(key!).catch(() => {}) }, [key, got?.settled, got?.last])
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])
  if (!got) return null
  const { f, before, last, settled, best } = got, { author } = f.lap, k = f.letter, name = author.name, gap = own ? own.post.lapTimeS - f.lap.lapTimeS : 0, ahead = own && gap < 0 && !isLevel(gap, lapLevel(own.post, f.lap))
  const answer = (e: MouseEvent) => {
    const from = e.currentTarget as HTMLElement, mine = own!, theirs = slots.find((x) => x.key === f.lap.id)!
    // The sheet says nothing of how it ended: that a lap of mine went is kept by it (talks.ts noteSent).
    stop.current?.()
    const off = stop.current = onKept((names) => { if (names.includes('friend-sent')) { off(); void noteAnswered(f.lap.id, mine.post.lapTimeS).catch(() => {}) } })
    void import('./SendFriend').then((m) => m.sendSlots(from, [theirs, mine], 1, theirs.post)).catch((x) => toast(lineOf(x), { bad: true }))
  }
  const better = settled && best && ms(best.post.lapTimeS) < ms(own!.post.lapTimeS) ? best : null
  const add = (label: string, first = true) => <button type="button" class={`k-btn ${first ? 'primary' : ''}`} onClick={() => addVideoFor(f.lap.id, name)}><Icon name="video-camera" size={20} />{label}</button>
  // The composer wants two laps that were kept.
  const write = attachOf(st) ? <button type="button" class={`k-btn ${ahead || before ? 'primary' : ''}`} onClick={() => compose(st)}><Icon name="pencil-simple" size={20} />Write to {name}</button> : null
  const next = !own ? (before ? <>{write}{best ? <a class="k-btn" href={to.compare(f.lap.id, best.key)}><Icon name="arrows-left-right" size={20} />Against my lap</a> : add('Add my video', false)}</> : best ? <a class="k-btn primary" href={to.compare(f.lap.id, best.key)}><Icon name="arrows-left-right" size={20} />Against my lap</a> : add('Add my video'))
    : !settled ? <button type="button" class="k-btn primary" onClick={answer}><Icon name="arrows-left-right" size={20} />Answer with my lap</button>
    : better ? <><a class="k-btn primary" href={to.compare(f.lap.id, better.key)}><Icon name="arrows-left-right" size={20} />Answer with my {lapTime(better.post.lapTimeS)}</a>{write}</>
    : ahead && write ? <>{write}{add('Add my next video', false)}</> : <>{add('Add my next video')}{write}</>
  const title = before ? (last ? <>{name} is back: {bySeconds(f.lap, before.lap)}</> : `Two of ${name}'s laps`) : k?.answers && slots.some((x) => x.key === k.answers) ? `${name} answered your lap` : settled ? `${name} has your lap` : `${name} sent you this lap`
  return (
    <header class="fh">
      <a class="fh-face" href={to.user(author.handle)} aria-label={name}><Avatar user={author} size={48} ring="new" /></a>
      <div class="fh-says">
        <h1>{title}</h1>
        <Asked laps={slots.map((x) => x.post)} />
        <p class="k-meta">From a file{k?.drivenOn ? ` · driven ${dayOf(k.drivenOn)}` : ''}{before ? ` · against their ${last ? 'last' : 'earlier'} lap` : own || best ? '' : ` · you have no lap at ${f.lap.track.name} yet`}
          {got.theirs.length > 1 ? <> · <a class="fh-all" href={to.friends(f.lap.track.id)}>All {got.theirs.length} laps</a></> : null}</p>
        {f.doubt ? <Doubtful of={f} /> : null}
        {before ? <NotedLine theirs={got.theirs} f={f} /> : null}
      </div>
      <div class="fh-do">
        {k?.analysis ? <a class="k-btn" href={to.analysis(`file-${f.lap.id}`)}><Icon name={k.analysis.talk ? 'microphone' : 'chart-line'} size={20} />{name}'s {k.analysis.talk ? 'talk' : 'notes'}</a> : null}
        {own?.key.startsWith('open-') && open ? <a class="k-btn" href="#/analyse"><Icon name="gauge" size={20} />My analysis</a> : null}
        <TalkLink st={st} />
        {next}
      </div>
    </header>
  )
}
