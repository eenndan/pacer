// Two laps at once in the feed (WEB-214): both videos, one over the other, locked to the same place on the track by pairSync.ts, with
// the gap between them as it grows; without both videos, the two karts from the line together on one track.
import { useFilm } from '../video/reels'
import { usePoster } from '../world/WorldPoster'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { gap, lapTime } from '../app/format'
import { within } from '../compare/spread'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { TrackArt } from '../kit/TrackArt'
import { compareHref } from '../compare/href'
import type { LapPost } from '../social/contracts'
import { atFraction, warped } from '../social/maths'
import { PairSync } from '../social/pairSync'
import { to } from '../social/routes'
import { Later, Poster, useMedia } from '../social/ui'
import { ride } from './toRide'
import { Replay, Ticker, duo } from '../social/watchHud'
import { Compare, Send } from './Acts'
import { pickOf } from './action'
import { type Two, loadTwo } from './around'
import { Begun } from './Begun'
import type { ItemProps } from './Lap'
import { Panel } from './Panel'
import { Scrub } from './Scrub'
import { askUntil } from './askUntil'
import { useSize, useTaps } from './use'
import { secs, whoSaid } from '../social/quicker'
import './Two.css'

void import('../social/lineWait').catch(() => {})

/** What parts them, in the figures the comparison prints. */
export function saysOf({ a, b, compared }: Two): string {
  const d = compared.lapMs, who = (d < 0 ? a : b).author.name, sign = d < 0 ? -1 : 1
  if (Math.abs(d) < compared.lapLevelMs) {
    const by = [...compared.rows].sort((p, q) => p.dMs - q.dMs), won = by[0], lost = by[by.length - 1]
    if (!won || !lost || won.dMs > -won.levelMs || lost.dMs < lost.levelMs) return `${whoSaid(a.author.name, b.author.name, d / 1000, Infinity)}`
    return `${whoSaid(a.author.name, b.author.name, d / 1000, Infinity)}. ${a.author.name} gains ${(-won.dMs / 1000).toFixed(2)} s in C${won.n} and loses ${(lost.dMs / 1000).toFixed(2)} s in C${lost.n}`
  }
  const most = [...compared.rows].sort((p, q) => sign * (q.dMs - p.dMs))[0]
  // "0.241 s quicker, 0.33 s of it in C2": a part larger than the whole, read three times by two of two (SRV-101).
  const at = (ms: number, name: string) => `, ${(ms / 1000).toFixed(2)} s ${ms > Math.abs(d) ? `won in ${name}, some lost elsewhere` : `of it in ${name}`}`
  const ahead = `${who} was ${secs(d / 1000)} quicker`, spread = compared.run ? at(compared.run.ms, compared.run.name) : `, ${within(compared.rest)}`
  return most && sign * most.dMs >= most.levelMs ? ahead + at(Math.abs(most.dMs), `C${most.n}`) : ahead + spread
}

export function TwoItem(props: ItemProps & { post: LapPost }) {
  const [two, set] = useState<Two | null>(null), [none, giveUp] = useState(false)
  const near = props.film || props.now
  useEffect(() => {
    if (!near || two) return
    let on = true
    // Without an answer it is not said that there is nobody.
    const end = askUntil(() => loadTwo(props.post).then((t) => { if (on) t ? set(t) : giveUp(true) }), () => giveUp(true))
    return () => { on = false; end() }
  }, [near])
  return (
    <article class="w-item two" data-id={`two ${props.post.id}`} style={{ top: `${100 * props.i}%` }} aria-posinset={props.i + 1} aria-setsize={props.n} aria-label={two ? `${two.a.author.name} and ${two.b.author.name} at ${two.a.track.name}` : 'Two laps compared'} inert={!props.now}>
      {two ? <Both {...props} two={two} /> : <div class="w-stage"><div class="w-pic">{none ? <TrackArt line={props.post.trace} head={0.1} foot={0.2} /> : <span class="k-skel w-load" />}</div>
        {none ? <div class="w-facts"><p class="w-time">Nobody to compare with yet</p></div> : null}</div>}
    </article>
  )
}

function Both(props: ItemProps & { two: Two }) {
  const { two, now, play, rate, sound } = props, { a, b, against } = two, lap = a.trace
  const begin = useMemo(() => pickOf(lap.t, two.compared.rows.map((r) => ({ n: r.n, enter: r.enter, ms: r.dMs, levelMs: r.levelMs, min: r.a.min }))), [two]), from = begin?.f ?? 0
  const tick = useMemo(() => { const t = new Ticker(); t.at(from); return t }, [])
  const ma = useMedia(a).media, mb = useMedia(b).media, va = ma?.video, vb = mb?.video, films = !!va && !!vb && props.film, [bad, spoilt] = useState(false), [there, come] = useState(false)
  const both = films && !bad, stage = useRef<HTMLDivElement>(null), box = useSize(stage)
  const ea = useRef<HTMLVideoElement>(null), eb = useRef<HTMLVideoElement>(null), figures = useRef<HTMLCanvasElement>(null)
  const sa = useFilm(both ? va!.url : null, ea), sb = useFilm(both ? vb!.url : null, eb), pa = usePoster(ma && !ma.posterUrl ? a : null, '16:9', begin?.s ?? 'start'), pb = usePoster(mb && !mb.posterUrl ? b : null, '16:9', begin ? atFraction(b.trace.t, atFraction(two.warp, from)) : 'start')
  const pair = useRef<PairSync | null>(null), replay = useRef<Replay | null>(null)
  useEffect(() => {
    if (!both) return
    const x = ea.current!, y = eb.current!
    x.muted = y.muted = true
    let place = tick.f
    const p = (pair.current = new PairSync(x, y, va!.t, warped(vb!.t, two.warp), va!.fps, (f) => { place = f }, (i, f) => { if (i === 0) tick.at(x.paused ? tick.f : place, f) }, vb!.fps))
    p.refused = () => props.onRefused(false)
    p.seek(tick.f)
    const ready = () => { if (x.readyState >= 2 && y.readyState >= 2) come(true) }
    for (const v of [x, y]) v.addEventListener('loadeddata', ready)
    // Round again: a pair has no `loop`, for the two do not end at once.
    const again = () => { p.seek(0); p.toggle() }
    x.addEventListener('ended', again)
    return () => {
      x.removeEventListener('ended', again)
      come(false)
      p.close()
      pair.current = null
      for (const v of [x, y]) { v.removeEventListener('loadeddata', ready); v.pause(); v.removeAttribute('src'); v.load() }
    }
  }, [both, va?.url, vb?.url])
  useEffect(() => {
    if (both || !now) return
    const r = (replay.current = new Replay(lap.t, (f) => tick.at(f)))
    r.seek(tick.f)
    return () => { r.close(); replay.current = null }
  }, [both, now])
  useEffect(() => {
    const p = pair.current, r = replay.current, on = now && play
    if (p) { p.rate = rate; if (p.playing !== on) p.toggle() }
    if (r) { r.rate = rate; if (r.playing !== on) r.toggle() }
    if (ea.current) ea.current.muted = !(now && sound)
  }, [both, now, play, rate, sound])
  const room = props.wide ? { head: 0.08, foot: 0.26, side: 0 } : { head: 0.21, foot: 0.28, side: 0.1 }
  useEffect(() => (figures.current ? duo(figures.current, tick, lap, against) : undefined), [two])
  const seek = (f: number) => { pair.current?.seek(f); if (replay.current) replay.current.seek(f); else tick.at(f, undefined) }
  useLayoutEffect(() => { if (now && tick.f !== from) seek(from) }, [now])
  useLayoutEffect(() => { if (now) props.give({ place: () => tick.f, seek, compare: () => { location.hash = compareHref(b.id, a.id) }, films: () => [ea.current, eb.current].filter((v) => v !== null) }) })
  useEffect(() => { if (now) return () => props.give(null) }, [now])
  const taps = useTaps({ one: props.onToggle, two: () => {}, hold: props.onFast })
  const name = (p: LapPost, side: 'a' | 'b') => <a class={`w-side-name ${side}`} href={to.lap(p.id)}><Avatar user={p.author} size={28} /><span><b>{p.mine ? 'You' : p.author.name}</b> <span class="tnum">{lapTime(p.lapTimeS)}</span></span></a>
  return (
    <>
      <div class={both ? 'w-stage films' : 'w-stage'} ref={stage}>
        <div class="w-pic" {...taps}>
          {both ? <div class={there ? 'w-films there' : 'w-films'}>
            {([[ea, sa, ma!.posterUrl ?? pa], [eb, sb, mb!.posterUrl ?? pb]] as const).map(([el, src, still], i) => <div key={i}>{still && !there ? <Poster url={still} /> : null}<video disableRemotePlayback ref={el} src={src} class={there ? 'seen' : ''} preload="auto" playsInline muted disablePictureInPicture tabIndex={-1} aria-label={`${(i ? b : a).author.name}'s video`} onError={(e) => { if (e.currentTarget.getAttribute('src')) spoilt(true) }} /></div>)}
          </div> : box ? props.film || now ? <Later load={ride} with={{ lap, other: against.line ?? null, corners: two.corners, tick, tall: !props.wide }} hold={<TrackArt line={lap} {...room} />} /> : <TrackArt line={lap} {...room} /> : null}
        </div>
        <span class="w-shade" aria-hidden="true" />
        {now && !play ? <span class="w-paused" aria-hidden="true"><Icon name="play" fill size={36} /></span> : null}
        <div class="w-names">{name(a, 'a')}{name(b, 'b')}</div>
        <canvas ref={figures} class="w-duo" role="img" aria-label="Both speeds and the gap at this place" />
        <div class="w-facts">
          {begin ? <Begun key={String(now)} tick={tick} t={lap.t} begin={begin} says={begin.ms ? `C${begin.n} · ${gap(begin.ms / 1000)}` : `C${begin.n} · slowest corner`} onStart={() => seek(0)} /> : null}
          <p class="w-says">{saysOf(two)}</p>
          <p class="w-where"><a href={to.track(a.track.id)}>{a.track.name}</a> · {a.vehicleClass}</p>
          <a class="k-btn primary w-go" href={compareHref(b.id, a.id)}><Icon name="square-split-horizontal" size={20} />Compare corner by corner</a>
        </div>
        <Scrub tick={tick} lap={lap} rival={against} corners={two.corners} pins={[]} onSeek={seek} />
      </div>
      <div class="w-acts">
        <Compare id={b.id} vs={a.id} label="Compare these laps" />
        <Send what={{ kind: 'compare', a: a.id, b: b.id }} />
      </div>
      {props.wide ? <Panel tick={tick} lap={lap} rival={against} corners={two.corners} onSeek={seek} /> : null}
    </>
  )
}
