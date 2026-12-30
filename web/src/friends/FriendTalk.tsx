// The talk so far (WEB-287), as a story: whoever spoke, over their lap or the two they spoke about, and at its end "Your turn". Everything in it came
// in files, and an answer is one more file; nothing here says it was sent by the app.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { composeHref } from '../analyses/compose'
import { inOrder } from '../analyses/model'
import { usePair } from '../analyses/usePair'
import { lapsOf, withOwn } from '../community/reader'
import { useLive } from '../community/use'
import { lapLevel } from '../compare/level'
import { fromPost, myBestBeside } from '../compare/storeLaps'
import type { Slot } from '../compare/store'
import { Avatar } from '../kit/Avatar'
import { Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { toast } from '../kit/toast'
import { TrackArt } from '../kit/TrackArt'
import { NotHere } from '../social/NotHere'
import type { LapPost, User } from '../social/contracts'

import { to } from '../social/routes'
import { Failed, Later, lineOf } from '../social/ui'
import { soundOf } from '../talk/keep'
import { addVideoFor } from './awaited'
import { dayAgo, faceOf } from './faces'
import { Doubtful } from './bits'
import { FRIENDS, sentLaps, type FriendLap } from './letters'
import { and } from './names'
import { TALKS, isMe, othersIn, talk, turnSound, type KeptSaid, type KeptTalk, type KeptTurn } from './talks'
import { saySent, wentWords } from './went'
import { besideSaid } from '../social/quicker'
import './friendTalk.css'

interface Step { t: KeptTurn; who: User; me: boolean; to: string; lap: LapPost | null; before: LapPost | null; /** What is known of their lap: whether they are who they seem. */ f?: FriendLap }
interface Told { k: KeptTalk; steps: Step[]; others: string[]; /** The two that are talked about next. */ pair: [LapPost, LapPost] | null; theirs: LapPost | null; own: Slot | null; mine: boolean }
async function told(id: string): Promise<Told | null> {
  const [r, k] = await Promise.all([withOwn(), talk(id)])
  if (!k) return null
  const me = r.me ?? { handle: '', name: '' }, posts = await lapsOf(k.turns.flatMap((t) => [t.lap, t.analysis?.a, t.analysis?.b]).flatMap((x) => (x && r.lap(x) ? x : [])), r), of = (x?: string) => (x && posts.get(x)) || null
  const { turns } = k, others = othersIn(k, me)
  const sent = await sentLaps(undefined, r)
  const steps = turns.map((t, i): Step => {
    const p = k.people[t.by]!, lap = of(t.lap), before = turns.slice(0, i).map((x) => of(x.lap)).reverse().find((x) => x && lap && x.track.id === lap.track.id && x.id !== lap.id) ?? null
    return { t, who: t.mine && r.me ? r.me : faceOf(r, p), me: !!t.mine, to: and([...new Set(k.people.flatMap((x, j) => (x === p || (t.mine && isMe(k, j, me)) ? [] : isMe(k, j, me) ? 'you' : x.name)))].sort((x, y) => Number(y === 'you') - Number(x === 'you'))), lap, before, ...(t.mine || !lap ? {} : { f: sent.find((x) => x.lap.id === lap.id) }) }
  })
  if (turns.some((t) => t.analysis && (t.analysis.notes.length || !t.analysis.talk))) story().catch(() => {})
  const last = [...turns].reverse(), x = last.map((t) => t.analysis).find((a) => a && of(a.a) && of(a.b)), theirs = last.flatMap((t) => [of(t.lap), of(t.analysis?.a), of(t.analysis?.b)]).find((p) => p && !p.mine) ?? null
  const own = theirs && await myBestBeside(fromPost(theirs)).catch(() => null)
  return { k, steps, others: others.map((p) => p.name), pair: x ? [of(x.a)!, of(x.b)!] : theirs && own && !own.local ? [own.post, theirs] : null, theirs, own, mine: !!turns.at(-1)?.mine }
}
const take = () => import('./TakeCorners')
const replay = () => import('../talk/Shown')
/** With the player, which a turn that is a lap or a few words needs nothing of: asked for as soon as one of the turns does. */
const story = () => import('../analyses/Story').then((m) => ({ default: m.Story }))

function Over({ id, x, theirs }: { id: string; x: KeptSaid; /** A friend said it. */ theirs: boolean }) {
  const { pair, error, retry } = usePair(x.a, x.b), key = JSON.stringify(x), [now] = useState(() => ({ key, talk: x.talk, notes: inOrder(x.notes) }))
  if (error) return <Failed line={error} retry={retry} />
  if (!pair) return <Skeleton ratio="16 / 9" radius={18} />
  return <div class="ft-over">{now.talk ? <Later load={replay} with={{ pair, talk: now.talk, sound: () => soundOf(turnSound(id)) }} /> : null}{now.notes.length || !now.talk ? <Later load={story} with={{ pair, notes: now.notes }} hold={<Skeleton ratio="16 / 9" radius={18} />} /> : null}{theirs ? <Later quiet load={take} with={{ pair, said: x }} /> : null}</div>
}
function Turn({ s }: { s: Step }) {
  const { t, who, lap, before } = s, x = t.analysis
  return (
    <section class="ft-turn" aria-label={s.me ? 'You' : who.name}>
      <header><Avatar user={who} size={48} /><div><h1 tabIndex={-1}>{s.me ? 'You' : who.name}</h1><p class="k-meta">{s.to ? `To ${s.to} · ` : s.me ? '' : 'Sent you this · '}{lap ? `${lap.track.name} · ` : ''}{dayAgo(t.at)}</p></div></header>
      {s.f?.doubt ? <Doubtful of={s.f} /> : null}
      {t.note ? <p class="ft-note">{t.note}</p> : null}
      {x ? <Over id={t.id} x={x} theirs={!s.me} /> : lap ? (
        <div class="ft-lap" data-theme="dark"><TrackArt line={lap.trace} foot={0.3} /><div><LapTime s={lap.lapTimeS} size="l" />{before ? <span class="ft-gap">{besideSaid(lap.lapTimeS - before.lapTimeS, lapLevel(lap, before), before.mine ? 'your lap' : before.author.name)}</span> : null}<span class="k-meta">{lap.track.name}</span></div></div>
      ) : t.lap || t.note ? null : <p class="k-meta">This lap isn't here any more.</p>}
      {x?.text ? <p class="ft-text">{x.text}</p> : null}
      {t.more ? <p class="k-meta">A newer Pacer wrote more here. It goes along in your answer.</p> : null}
    </section>
  )
}
function Yours({ is }: { is: Told }) {
  // One's own lap first, where it is one of the two: it is sent as one's own.
  const { k, others, pair, theirs, own, mine } = is, out = k.turns.at(-1)?.out, asks = mine && out !== 'sent', whom = and(others), spoken = [...pair ?? []].sort((a, b) => Number(!!b.mine) - Number(!!a.mine))
  const bad = (e: unknown) => toast(lineOf(e), { bad: true }), send = (e: MouseEvent, withLap: boolean) => {
    const from = e.currentTarget as HTMLElement
    void import('./SendFriend').then(async (m) => void await (withLap && own ? m.sendSlots(from, [own], 0, theirs, k) : m.openSendFriend(from, { post: spoken[0] ?? theirs!, vs: spoken[1] ?? null, analysis: null, talk: k }))).catch(bad)
  }
  return (
    <section class="ft-turn ft-yours" aria-label={mine ? 'Their turn' : 'Your turn'}>
      <span class="ft-mark"><Icon name={asks ? 'file-arrow-up' : mine ? 'clock' : 'chat-circle'} size={32} /></span>
      <h1 tabIndex={-1}>{asks ? wentWords(whom || 'your friend', out) : mine ? `Waiting for ${whom || 'an answer'}` : 'Your turn'}</h1>
      <p class="k-meta">{asks ? 'By mail or any messenger: Pacer sends nothing itself.' : mine ? 'Their answer comes as a file. Open it here.' : `Your answer is a file for ${whom || 'your friend'}, which you send yourself.`}</p>
      <div class="ft-ways">
        {asks ? <button type="button" class="k-btn big primary" onClick={() => void saySent([k]).catch(bad)}><Icon name="check" size={20} />Yes, sent</button> : null}
        {own && theirs ? <button type="button" class={`k-btn big ${mine ? '' : 'primary'}`} onClick={(e) => send(e, true)}><Icon name="arrows-left-right" size={20} />Answer with my lap</button> : null}
        {theirs && !own ? <button type="button" class={`k-btn big ${mine ? '' : 'primary'}`} onClick={() => addVideoFor(theirs.id, theirs.author.name)}><Icon name="video-camera" size={20} />Add my video</button> : null}
        {pair ? <a class="k-btn big" href={`${to.compare(pair[1].id, pair[0].id)}?talk`}><Icon name="microphone" size={20} />Record your voice</a> : null}
        {pair ? <a class="k-btn big" href={composeHref({ a: pair[0].id, b: pair[1].id })}><Icon name="pencil-simple" size={20} />Write notes</a> : null}
        {theirs && (pair || !own) ? <button type="button" class="k-btn big" onClick={(e) => send(e, false)}><Icon name="paper-plane-tilt" size={20} />Send a few words</button> : null}
        {theirs ? <a class="k-btn big" href={pair ? to.compare(pair[1].id, pair[0].id) : to.compare(theirs.id)}><Icon name="square-split-horizontal" size={20} />Open in Compare</a> : null}
      </div>
    </section>
  )
}

export default function FriendTalk(props: { id: string }) {
  const got = useLive(() => told(props.id), [props.id], [TALKS, ...FRIENDS]), is = got.data, [at, go] = useState<number | null>(null), page = useRef<HTMLDivElement>(null), moved = useRef(false)
  const n = is ? is.steps.length + 1 : 0
  // It opens at the first turn since one's own last: what was said before is a press away.
  const first = is ? Math.min(is.mine ? is.steps.length : is.steps.map((s) => s.me).lastIndexOf(true) + 1, n - 1) : 0, i = Math.min(at ?? first, n - 1)
  const step = (d: number) => { const to = i + d; if (to >= 0 && to < n) { moved.current = true; go(to) } }
  const now = useRef(step)
  now.current = step
  // One more turn is here, one's own that was just sent or a friend's: on to what comes after it.
  const many = useRef(0)
  useEffect(() => { if (is) { if (many.current && many.current !== is.steps.length) go(null); many.current = is.steps.length } }, [is?.steps.length])
  useEffect(() => { if (is) document.title = `${and(is.others) || 'A talk'} — Pacer` }, [is?.others.join()])
  useLayoutEffect(() => { if (moved.current) { page.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true }); scrollTo({ top: 0 }) } }, [i])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.altKey || e.ctrlKey || e.metaKey || (e.target as HTMLElement).closest('input, textarea, video, [role=slider], [role=radiogroup], .ft-over, dialog')) return; if (e.key === 'ArrowRight') now.current(1); else if (e.key === 'ArrowLeft') now.current(-1) }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  if (got.error) return <Failed line={got.error} retry={got.retry} />
  if (got.data === null) return <Missing id={props.id} />
  const s = is!.steps[i]
  return (
    <div ref={page} class="k-page ft">
      <nav class="ft-bar" aria-label="The talk so far">{[...is!.steps.map((x) => (x.me ? 'You' : x.who.name)), is!.mine ? 'Their turn' : 'Your turn'].map((name, k) => <button key={k} type="button" aria-label={`${k + 1} of ${n}: ${name}`} aria-current={k === i ? 'step' : undefined} class={k <= i ? 'on' : ''} onClick={() => { moved.current = true; go(k) }} />)}</nav>
      {s ? <Turn key={s.t.id} s={s} /> : <Yours is={is!} />}
      <div class="ft-go">
        {i ? <button type="button" class="k-btn" onClick={() => step(-1)}><Icon name="arrow-left" size={20} />Back</button> : <span />}
        {i < n - 1 ? <button type="button" class="k-btn primary" onClick={() => step(1)}>{i === n - 2 && !is!.mine ? 'Your turn' : 'Next'}<Icon name="caret-right" size={20} /></button> : null}
      </div>
    </div>
  )
}
/** Asked for and not there yet, or never: the first answer says which. */
function Missing({ id }: { id: string }) {
  const [gone, set] = useState(false), [lost, lose] = useState<string | null>(null), [turn, anew] = useState(0)
  useEffect(() => { let on = true; lose(null); void talk(id).then((k) => { if (on && !k) set(true) }, (e) => { if (on) lose(lineOf(e)) }); return () => { on = false } }, [id, turn])
  return lost ? <Failed line={lost} retry={() => anew(turn + 1)} /> : gone ? <NotHere title="This talk isn't here" label="Friends' laps" href="#/friends" /> : <div class="k-page ft" aria-busy="true"><Skeleton h={48} w="60%" /><Skeleton ratio="16 / 9" radius={18} /></div>
}
