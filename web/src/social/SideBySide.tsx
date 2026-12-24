// Two laps' videos side by side (WEB-105), locked to the same place on the track (pairSync.ts): this lap's in
// real time, the other's following it. One transport for both; the map and the trace under them carry the
// same cursor. Both start muted, and at most one is heard.

import { useEffect, useRef, useState, type MutableRef } from 'preact/hooks'
import { U, gap, kmh, lapTime } from '../app/format'
import { api } from './api'
import type { Clip, Stretch } from './clipSync'
import type { LapPost, LapTrace } from './contracts'
import { ICON, Icon, Waiting } from './LapVideo'
import { atFraction, warped } from './maths'
import { PairSync } from './pairSync'
import type { Ref } from './refs'
import { to } from './routes'
import { Failed, useAsync, useMedia } from './ui'

type Sound = 'off' | 'a' | 'b'
const STEP_BACK = 'M17.5 6v12l-8-6zM6.5 6H9v12H6.5z', STEP_ON = 'M6.5 6v12l8-6zM15 6h2.5v12H15z'

type See = (f: number) => void
/** Its clock is its own picture's (WEB-141), before the first frame the poster's: the cursor, `at`, may be on its way elsewhere. */
function Pane(props: { see?: MutableRef<See>; bad?: boolean; name: string; lapTimeS: number; trace: LapTrace; at: number; post: LapPost | null; fraction: number | null; el: MutableRef<HTMLVideoElement | null>; onError: () => void; onClick: () => void }) {
  const { post, trace } = props, media = post?.media, v = media?.video
  const [seen, see] = useState<number | null>(null), at = (props.bad ? null : seen ?? (v && media!.posterUrl ? 0 : null)) ?? props.at
  if (props.see) props.see.current = see
  return (
    <figure class="soc-pane">
      {v ? (
        <div class="soc-screen" style={{ aspectRatio: `${v.width} / ${v.height}` }}>
          <video key={v.url} ref={props.el} src={v.url} poster={media!.posterUrl ?? undefined} preload="auto" muted playsInline onClick={props.onClick} aria-label={`${props.name}: the lap's video`} onError={props.onError} />
        </div>
      ) : media ? <Waiting post={post!} fraction={props.fraction} /> : <div class="soc-screen soc-wait" aria-busy="true" />}
      <figcaption><b>{props.name}</b> <span class="note tnum">{lapTime(props.lapTimeS)}</span>
        <span class="tnum now">{lapTime(atFraction(trace.t, at))} · {kmh(atFraction(trace.speed, at))} {U.speed}</span></figcaption>
    </figure>
  )
}

export default function SideBySide(props: { post: LapPost; fraction: number | null; vs: Ref; vsName: string; at: number | null; onAt: (f: number) => void; sync: MutableRef<Clip | null>; stretch?: Stretch; onClose: () => void }) {
  const { post, vs, sync } = props, at = props.at ?? 0
  const theirs = useAsync(() => api.post(vs.id), [vs.id])
  return (
    <section class="soc-video soc-pair" aria-label="Two laps side by side">
      {theirs.error ? <Failed line={theirs.error} retry={props.onClose} label="One video" /> : theirs.data ? <Two {...props} at={at} other={theirs.data} sync={sync} /> : <Pane name={post.author.name} lapTimeS={post.lapTimeS} trace={post.trace} at={at} post={null} fraction={null} el={{ current: null }} onError={() => {}} onClick={() => {}} />}
    </section>
  )
}

function Two(props: { post: LapPost; fraction: number | null; other: LapPost; vs: Ref; vsName: string; at: number; onAt: (f: number) => void; sync: MutableRef<Clip | null>; stretch?: Stretch; onClose: () => void }) {
  const { post, other, at, sync } = props
  const their = useMedia(other)
  const a = useRef<HTMLVideoElement>(null), b = useRef<HTMLVideoElement>(null)
  const pair = useRef<PairSync | null>(null), sees = [useRef<See>(() => {}), useRef<See>(() => {})] as const
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState(1)
  const [sound, setSound] = useState<Sound>('off')
  const [error, say] = useState(false)
  const now = useRef({ at, onAt: props.onAt })
  now.current = { at, onAt: props.onAt }
  const ua = post.media?.video?.url, ub = other.media?.video?.url
  // The other clip's times at the places of this lap (WEB-205). The same array throughout: the two players hold it, and the match may come after them.
  const tb = useRef<number[]>([]).current, { warp } = props.vs, theirT = other.media?.video?.t
  useEffect(() => {
    if (!theirT) return
    tb.splice(0, tb.length, ...(warp ? warped(theirT, warp) : theirT))
    const p = pair.current
    if (p && !p.playing) p.seek(p.place)
  }, [theirT, warp])
  useEffect(() => {
    if (!ua || !ub) return
    const va = a.current!, vb = b.current!, v = post.media!.video!
    const p = new PairSync(va, vb, v.t, tb, v.fps, (f) => now.current.onAt(f), (i, f) => sees[i].current(f), other.media!.video!.fps)
    pair.current = sync.current = p
    va.muted = vb.muted = true
    p.seek(now.current.at)
    const off = new AbortController()
    for (const [e, on] of [['play', true], ['pause', false]] as const) va.addEventListener(e, () => setPlaying(on), { signal: off.signal })
    return () => {
      off.abort()
      p.close()
      pair.current = sync.current = null
      for (const x of [va, vb]) {
        x.pause()
        x.removeAttribute('src')   // lets go of the decoder and the file at once
        x.load()
      }
    }
  }, [ua, ub])
  // A cursor moved in the moment before the two were tied together.
  useEffect(() => { const p = pair.current; if (p && !p.playing && p.place !== at) p.seek(at) }, [at, ua, ub])
  const { stretch } = props
  useEffect(() => { if (stretch && pair.current) pair.current.stretch = stretch }, [stretch, ua, ub])
  useEffect(() => { if (pair.current) pair.current.rate = rate }, [rate, ua, ub])
  useEffect(() => {
    if (a.current) a.current.muted = sound !== 'a'
    if (b.current) b.current.muted = sound !== 'b'
  }, [sound, ua, ub])
  const toggle = () => pair.current?.toggle()
  const ready = !!ua && !!ub
  const names = [post.author.name, props.vsName === 'Record' ? other.author.name : props.vsName] as const
  const d = atFraction(post.trace.t, at) - atFraction(props.vs.trace.t, at)
  const scrub = (f: number) => { props.onAt(f); pair.current?.seek(f) }
  const pane = { at, bad: error, onError: () => say(true), onClick: toggle }
  return (
    <>
      <div class="soc-panes">
        <Pane {...pane} see={sees[0]} name={names[0]} lapTimeS={post.lapTimeS} trace={post.trace} post={post} fraction={props.fraction} el={a} />
        <Pane {...pane} see={sees[1]} name={names[1]} lapTimeS={other.lapTimeS} trace={props.vs.trace} post={other} fraction={their.fraction} el={b} />
      </div>
      <input type="range" class="soc-scrub" min={Math.round(1000 * (stretch?.[0] ?? 0))} max={Math.round(1000 * (stretch?.[1] ?? 1))} value={Math.round(at * 1000)} disabled={!ready} aria-label="Place on the lap, both videos"
        aria-valuetext={`${Math.round(at * 100)}% of the lap`} onInput={(e) => scrub(Number(e.currentTarget.value) / 1000)} />
      <div class="soc-controls">
        <button type="button" aria-label="One frame back" disabled={!ready} onClick={() => pair.current?.step(-1)}><Icon d={STEP_BACK} /></button>
        <button type="button" aria-label={playing ? 'Pause' : 'Play'} disabled={!ready} onClick={toggle}><Icon d={playing ? ICON.pause : ICON.play} /></button>
        <button type="button" aria-label="One frame on" disabled={!ready} onClick={() => pair.current?.step(1)}><Icon d={STEP_ON} /></button>
        <select aria-label="Playback speed" value={String(rate)} onChange={(e) => setRate(Number(e.currentTarget.value))}>
          <option value="1">1×</option><option value="0.5">0.5×</option><option value="0.25">0.25×</option>
        </select>
        <select aria-label="Sound" value={sound} onChange={(e) => setSound(e.currentTarget.value as Sound)}>
          <option value="off">Sound off</option><option value="a">{names[0]}</option><option value="b">{names[1]}</option>
        </select>
        <b class={`tnum soc-pair-d ${d > 0 ? 'slower' : d < 0 ? 'faster' : ''}`}>Δ {gap(d)}</b>
        <button type="button" class="soc-pair-off" onClick={props.onClose}>One video</button>
      </div>
      {error ? <p class="soc-err" role="alert">This browser can't play one of these videos.</p> : null}
      <p class="note">Locked to the same place on the track: {names[0]} in real time, the other a little faster or slower to match. <a href={to.lap(props.vs.id)}>Open the other lap</a></p>
    </>
  )
}
