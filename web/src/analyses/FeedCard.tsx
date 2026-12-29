// A comparison in the feed (WEB-222): the two laps over each other with the live gap, and the first thing found, in one sentence. Its
// videos are there while it is in sight, and play the first note's corner round and round.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { openSend } from '../community/send'
import { likeAnalysis } from '../community/api/analyses'
import type { Analysis } from '../community/types'
import ComparePlayer from '../compare/ComparePlayer'
import { nameOf } from '../compare/names'
import { Result } from '../compare/Result'
import { gapOf, elsewhere, lapMs, lossAt, lostCorners, partSays } from '../compare/say'
import { mostSays, rowsOf } from '../compare/walk'
import type { CompareEngine, Span } from '../compare/types'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { TrackArt } from '../kit/TrackArt'
import { toast } from '../kit/toast'
import type { LapPost } from '../social/contracts'
import { to } from '../social/routes'
import { day, failed, plural } from '../social/ui'
import { usePoster } from '../world/WorldPoster'
import { compared } from './compared'
import { LAP, REF, ago, stopOf } from './model'
import { Slot } from './parts'
import { Seat, useNumbers } from './seat'
import { usePair, type Pair } from './usePair'
import { baseOf, notesAt, turned } from './turned'
import { useSides } from './useSides'
import './card.css'
import './story.css'

function Live(props: { pair: Pair; x: Analysis }) {
  const { pair, x } = props, numbers = useNumbers(), { sides, moved, level } = useSides(pair), sync = useRef<CompareEngine | null>(null)
  const window = useMemo((): Span => { const n = notesAt(x, pair.cmp)[0]; if (!n) return [0, 1]; const s = stopOf(pair.cmp, n); return [s.lead, Math.min(1, s.end + 0.02)] }, [pair.cmp])
  // Not before both pictures are there.
  useEffect(() => {
    let off = false
    void sync.current?.settled().then(() => { const e = sync.current; if (!off && e && !e.playing) e.toggle() })
    return () => { off = true }
  }, [sides])
  return <ComparePlayer numbers={numbers} a={sides[0]} b={sides[1]} level={level} sync={sync} onPlace={moved} focus={1} chrome="bare" view="stack" window={window} loop />
}
function Awake(props: { x: Analysis }) {
  const { a, b } = turned(props.x), { pair } = usePair(a.id, b.id, undefined, props.x.id, baseOf(props.x))
  return pair ? <div class="an-live"><Live pair={pair} x={props.x} /></div> : null
}
const Half = (props: { p: LapPost; slot: 0 | 1; still?: boolean }) => {
  const { p, slot } = props, drawn = usePoster(p, props.still ? '1:1' : '16:9'), poster = p.media?.posterUrl ?? drawn
  return <span class="an-half">{poster ? <img src={poster} alt="" loading="lazy" /> : <TrackArt line={p.trace} />}<span class="an-half-who"><b><Slot slot={slot} />{nameOf(p)}</b><LapTime s={p.lapTimeS} size="m" /></span></span>
}

/** Where most of it goes, in one sentence; '' until it is worked out. */
export function useFinding(of: Analysis): string {
  const x = turned(of)
  const [finding, find] = useState('')
  useEffect(() => {
    let off = false
    compared(x.a, x.b, x.id, baseOf(of)).then(({ cmp }) => { const l = rowsOf(cmp, LAP), top = lostCorners(cmp, LAP, REF)[0]?.part ?? (l.runs.some((r) => r.ms > 0) ? undefined : [...l.lose, ...l.gain].find((x) => !x.run && !x.of)?.from)   /* half of a corner with its way out is not named by itself */; const who = { names: [nameOf(x.b), nameOf(x.a)], focus: LAP, ref: REF, alike: x.a.conditions === x.b.conditions && x.a.vehicleClass === x.b.vehicleClass }; const more = top !== undefined && lossAt(cmp, top, LAP, REF) > Math.max(0, gapOf(cmp, LAP, REF)) + 5   // of more than the whole lap it is said why
      if (!off) find(top !== undefined ? partSays(cmp, top, who).replace(/ s\./, more ? ` s${elsewhere(gapOf(cmp, LAP, REF), !!x.a.mine, lapMs(cmp, LAP, REF))}.` : '$&') : mostSays(cmp, who)?.[0] ?? '') }, console.error)
    return () => { off = true }
  }, [x.a.id, x.b.id])
  return finding
}
/** The two laps, which play while they are in sight. `still`: never by themselves, and side by side: for a grid. */
export function LivePair(props: { of: Analysis; still?: boolean; leave?: () => void }) {
  const { still } = props, x = turned(props.of), box = useRef<HTMLAnchorElement>(null), [seen, see] = useState(false)
  useEffect(() => {
    if (still || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const look = new IntersectionObserver(([e]) => { clearTimeout(timer); if (e!.intersectionRatio > 0.65) timer = setTimeout(() => see(true), 350); else if (e!.intersectionRatio < 0.3) see(false) }, { threshold: [0, 0.3, 0.65, 0.8] })
    look.observe(box.current!)
    return () => { clearTimeout(timer); look.disconnect() }
  }, [still])
  return (
    <Seat.Provider value={x.seat ?? 1}><a ref={box} data-seat={x.seat} class={`an-media ${still ? 'still' : ''}`} href={to.analysis(x.id)} onClick={props.leave} data-theme="dark" aria-label={`Open the comparison: ${x.title}`}>
      <Half p={x.b} slot={0} still={still} /><Half p={x.a} slot={1} still={still} />
      {seen ? <Awake x={props.of} /> : null}
      <span class="an-tag"><Icon name="square-split-horizontal" size={16} />Comparison</span>
    </a></Seat.Provider>
  )
}
export function AnalysisCard(props: { of: Analysis; still?: boolean; i?: number; n?: number }) {
  const { of, still } = props, x = turned(of), finding = useFinding(of), [like, set] = useState({ likedByMe: x.likedByMe, likeCount: x.likeCount })
  useEffect(() => { set({ likedByMe: x.likedByMe, likeCount: x.likeCount }) }, [x.likedByMe, x.likeCount])
  const press = () => {
    const was = like, on = !like.likedByMe
    set({ likedByMe: on, likeCount: like.likeCount + (on ? 1 : -1) })
    likeAnalysis(x.id, on).then(set, (e) => { set(was); toast(failed(e), { bad: true }) })
  }
  return (
    <article class={`an-card ${still ? 'still' : ''}`} aria-posinset={props.n ? props.i! + 1 : undefined} aria-setsize={props.n} aria-label={`${x.author.name}, a comparison: ${x.title}`}>
      <header>
        <a class="an-author" href={to.user(x.author.handle)}><Avatar user={x.author} size={36} /><span><b>{x.author.name}{x.sample ? <i class="an-sample">Sample</i> : null}</b><span class="k-meta"><span title={day(x.createdAt)}>{ago(x.createdAt)}</span> · {x.b.track.name}</span></span></a>
      </header>
      <LivePair of={of} still={still} />
      <a class="an-card-said" href={to.analysis(x.id)}><Result a={x.a} b={x.b} no={[1, (x.seat ?? 1) + 1]} /></a>
      <div class="an-card-what"><h2><a href={to.analysis(x.id)}>{x.title}</a></h2><p>{finding}</p></div>
      {still ? null : <div class="an-card-acts">
        <button type="button" class={like.likedByMe ? 'liked' : ''} aria-pressed={like.likedByMe} aria-label="Like" onClick={press}><Icon name="heart" fill={like.likedByMe} />{like.likeCount || null}</button>
        <a href={to.analysis(x.id)} aria-label="Comments"><Icon name="chat-circle" />{x.commentCount || null}</a>
        {x.answerCount ? <a href={to.analysis(x.id)}><Icon name="arrows-left-right" />{plural(x.answerCount, 'answer')}</a> : null}
        <button type="button" aria-label="Send" onClick={(e) => void openSend({ kind: 'analysis', id: x.id }, e.currentTarget)}><Icon name="paper-plane-tilt" /></button>
      </div>}
    </article>
  )
}
