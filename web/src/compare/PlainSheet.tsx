// My lap beside a video that has no telemetry (WEB-286): a helmet camera's, a phone's. The marking sheet and its player, a chunk of its own that no
// comparison loads. The video is stopped where the kart crosses the line and, if one likes, in the corners, beside my own picture of the same place;
// then the two go in step by place (plain.ts), on the player's engine. It never becomes a lap: nothing here reaches the studio, a post or a board.
import type { MutableRef } from 'preact/hooks'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { Segmented } from '../kit/controls'
import { openSheet } from '../kit/Sheet'
import { TrackArt } from '../kit/TrackArt'
import { toast } from '../kit/toast'
import { api } from '../social/api'
import { FPS } from '../social/clipSync'
import type { ClipVideo, LapTelemetry, Track } from '../social/contracts'
import { atFraction } from '../social/maths'
import { plainText } from '../social/outside'
import { useMedia } from '../social/ui'
import { useFilm } from '../video/reels'
import { SeamFilm, tells, type Film } from '../video/seam'
import { askCompare } from './ask'
import { ElementEngine } from './elementEngine'
import { nameOf } from './names'
import { type PlainMark, type Spot, frameOf, offSays, paired, refuse, sorted, strange, timeAt, times } from './plain'
import { type Frames, cutShort, framesOf, whyNoPicture } from './plainFile'
import { keep, keptFor, lapId } from './plainKept'
import type { Slot } from './store'
import { outlineFor, telemetryFor } from './storeLaps'
import type { CompareClip } from './types'
import './PlainSheet.css'

/** A frame's length where the file does not say it: no camera is slower. */
const UNTOLD_S = 1 / 24, SHORT_S = 1
const clock = (s: number): string => { const c = Math.max(0, Math.floor(s * 100 + 1e-6)), m = Math.floor(c / 6000); return `${m}:${((c % 6000) / 100).toFixed(2).padStart(5, '0')}` }

/** My own film: one <video>, or two where the lap runs over into the next file. */
function Mine(props: { v: ClipVideo; name: string; el: MutableRef<Film | null>; onBad: () => void; onHere: () => void }) {
  const { v, el } = props, one = useRef<HTMLVideoElement>(null), two = useRef<HTMLVideoElement>(null), src = useFilm(v.url, one)
  useLayoutEffect(() => {
    const seam = two.current ? new SeamFilm([one.current!, two.current], v.next!.at) : null, all = [one.current!, two.current].flatMap((x) => x ?? []), f = (el.current = seam ?? one.current!)
    f.addEventListener('loadedmetadata', props.onHere)
    return () => { f.removeEventListener('loadedmetadata', props.onHere); seam?.close(); el.current = null; for (const x of all) { x.pause(); x.removeAttribute('src'); x.load() } }
  }, [])
  const a = { preload: 'auto', muted: true, playsInline: true, disablePictureInPicture: true, disableRemotePlayback: true, onError: props.onBad } as const
  return <><video {...a} ref={one} src={src} aria-label={`${props.name}: the lap's video`} />{v.next ? <video {...a} ref={two} class="off" src={v.next.url} aria-hidden="true" /> : null}</>
}

function Plain(props: { slot: Slot; tele: LapTelemetry; outline: Track['outline']; file: File }) {
  const { slot, tele, file } = props, id = lapId(slot.post), title = useMemo(() => plainText(file.name).slice(0, 80) || 'Video', [file])
  const was = useMemo(() => keptFor(id).find((k) => k.name === title && k.size === file.size), [])
  const [marks, setMarks] = useState<PlainMark[]>(was?.marks ?? []), [turn, setTurn] = useState(was?.turn ?? 0), [mode, setMode] = useState<'mark' | 'play'>((was?.marks.length ?? 0) > 1 ? 'play' : 'mark')
  const [corners, setCorners] = useState<Spot[]>([]), spots = useMemo((): Spot[] => [{ id: 'start', name: 'Start', at: 0 }, ...corners, { id: 'finish', name: 'Finish', at: 1 }], [corners]), nameIt = (k: string): string => spots.find((s) => s.id === k)?.name ?? k.toUpperCase()
  const [at, setAt] = useState('start'), spot = spots.find((s) => s.id === at) ?? spots[0]!, here = marks.find((m) => m.id === spot.id)
  const [t, setT] = useState(0), [length, setLength] = useState(0), [playing, setPlaying] = useState(false), [rate, setRate] = useState(1), [loud, setLoud] = useState(false), [no, setNo] = useState<string | null>(null), [bad, setBad] = useState<string | null>(null)
  const [frames, setFrames] = useState<Frames | null>(null), [cut, setCut] = useState(false), known = (frames?.starts.length ?? 0) > 1 ? frames!.starts : null
  const va = useRef<Film | null>(null), vb = useRef<HTMLVideoElement>(null), engine = useRef<ElementEngine | null>(null), bar = useRef<HTMLInputElement>(null), said = useRef<HTMLSpanElement>(null), dot = useRef<(f: number) => void>(() => {})
  const [dead, setDead] = useState(false), { media } = useMedia(slot.post), film = dead || media?.state !== 'ready' ? null : media.video ?? null
  const url = useMemo(() => URL.createObjectURL(file), [file])
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  useEffect(() => {
    let live = true
    void framesOf(file).then((f) => { if (live) setFrames(f) })
    void cutShort(file).then((is) => { if (live) setCut(is) })
    askCompare({ laps: [tele], ref: 0, outline: props.outline }).then((a) => { if (live) setCorners(a.corners.map((c) => ({ id: `c${c.n}`, name: `C${c.n}`, at: c.apex }))) }, () => { /* the line alone, then */ })
    return () => { live = false }
  }, [])
  useEffect(() => { if (marks.length || was) keep({ lap: id, name: title, size: file.size, turn: turn as 0, marks }) }, [marks, turn])

  // ---- the video while it is marked ----
  const want = useRef<number | null>(null), shown = useRef<number | null>(null), last = useRef(-1)
  const pump = () => { const v = vb.current; if (v && want.current !== null && !v.seeking && v.readyState > 0) { v.currentTime = want.current; want.current = null } }
  const now = (): number => want.current ?? vb.current?.currentTime ?? 0
  /** Into the middle of the frame that is on at `s`, so that no rounding shows its neighbour. */
  const seek = (s: number) => {
    const to = Math.min(Math.max(0, s), Math.max(0, length - 0.001))
    if (known) { const k = frameOf(known, to), end = known[k + 1] ?? known[k]! + UNTOLD_S; want.current = (known[k]! + Math.min(end, length || end)) / 2 } else want.current = to
    shown.current = null
    setT(want.current)
    pump()
  }
  const step = (n: number) => { vb.current?.pause(); if (known) seek(known[Math.min(known.length - 1, Math.max(0, frameOf(known, now()) + n))]!); else seek(now() + n / 30) }
  const hop = (s: number) => { vb.current?.pause(); seek(now() + s) }
  const goTo = (s: Spot, all = marks) => {
    setAt(s.id)
    setNo(null)
    vb.current?.pause()
    const there = all.find((m) => m.id === s.id)?.t ?? timeAt(tele.t, all, s.at)
    if (there !== null) seek(there)
  }
  const put = () => {
    const v = vb.current
    if (!v) return
    v.pause()
    const k = known ? frameOf(known, v.currentTime) : 0, begins = known ? known[k]! : shown.current ?? v.currentTime
    // Where a file was cut short the browser goes on showing the last picture it has: what is not seen is not marked.
    if (v.seeking || want.current !== null || v.readyState < 2 || (cut && tells(v) && Math.abs(last.current - begins) > 0.05)) return setNo('There is no picture here. Wait a moment, or go to another place.')
    const why = refuse(marks, spot, begins, nameIt)
    if (why) return setNo(why)
    const frame = known ? (known[k + 1] ?? begins + UNTOLD_S) - begins : UNTOLD_S, all = sorted([...marks.filter((m) => m.id !== spot.id), { id: spot.id, at: spot.at, t: begins, frame }])
    setMarks(all)
    setNo(null)
    const free = spots.filter((s) => !all.some((m) => m.id === s.id)), next = (spot.at === 0 || spot.at === 1 ? free.find((s) => s.at === 0 || s.at === 1) : undefined) ?? free.find((s) => s.at > spot.at) ?? free[0]
    if (next && !here) goTo(next, all)
  }
  const drop = () => { setMarks(marks.filter((m) => m.id !== spot.id)); setNo(null) }
  const loaded = () => {
    const v = vb.current!
    // A video written as it was filmed (a browser's own recorder) knows its length only once it has been to its end.
    if (v.duration === Infinity) { v.addEventListener('durationchange', loaded, { once: true }); v.currentTime = 1e7; return }
    if (!v.videoWidth) return void whyNoPicture(file).then(setBad)
    if (v.duration < SHORT_S) return setBad(`This video is ${v.duration.toFixed(1)} s long: too short to line up.`)
    setLength(v.duration)
  }
  useEffect(() => { if (length && mode === 'mark') { if (here || marks.length) goTo(spot); else seek(0) } }, [length, mode, !!known])
  useEffect(() => {
    const v = vb.current
    if (!v || mode !== 'mark') return
    let live = true
    const tell = () => { if (live && !v.seeking && want.current === null) setT(v.currentTime) }
    const next: VideoFrameRequestCallback = (_, m) => { if (!live) return; shown.current = last.current = m.mediaTime; if (!v.paused) tell(); v.requestVideoFrameCallback(next) }
    if (tells(v)) v.requestVideoFrameCallback(next)
    const on = [['seeked', () => { pump(); tell() }], ['timeupdate', tell], ['play', () => setPlaying(true)], ['pause', () => { setPlaying(false); if (want.current === null && !v.seeking) seek(v.currentTime) }]] as const
    for (const [k, f] of on) v.addEventListener(k, f)
    v.playbackRate = rate
    return () => { live = false; for (const [k, f] of on) v.removeEventListener(k, f) }
  }, [mode, length, known, rate])
  useEffect(() => { if (vb.current && mode === 'mark') vb.current.muted = !loud; if (engine.current) engine.current.sound = loud ? 'b' : 'off' }, [loud, mode])

  // ---- my own picture of the place that is marked ----
  const guide = () => { if (mode === 'mark') { if (va.current && film) va.current.currentTime = atFraction(film.t, spot.at) + 0.001; dot.current(spot.at) } }
  const guided = useRef(guide)
  guided.current = guide
  useEffect(() => guided.current(), [spot.id, spot.at, mode, film?.url])

  // ---- both, in step ----
  const pair = useMemo(() => paired(tele.t, film?.t ?? tele.t, marks), [marks, film])
  const paint = (f: number) => {
    if (bar.current) bar.current.value = String(f)
    if (said.current) said.current.textContent = `${Math.round(f * 100)}% of the lap`
    dot.current(f)
  }
  useEffect(() => {
    const v = vb.current
    if (mode !== 'play' || !pair || !v || !length) return
    const clip = (url_: string, w: number, h: number, fps: number, s: readonly number[]): CompareClip => ({ id: url_, name: '', url: url_, width: w, height: h, fps, t: s }), fps = known ? (known.length - 1) / (known[known.length - 1]! - known[0]!) : 30
    want.current = null
    const e = new ElementEngine({ stage: v, a: film ? clip(film.url, film.width, film.height, film.fps ?? FPS, pair.ta) : null, b: clip(url, v.videoWidth, v.videoHeight, fps, pair.tb), va: film ? va.current : null, vb: v, ta: pair.ta, tb: pair.tb },
      { moved: paint, aimed: paint, shown: () => {}, playing: setPlaying })
    engine.current = e
    e.loops = false
    e.rate = rate
    e.sound = loud ? 'b' : 'off'
    e.keep([pair.from, pair.to])
    e.seek(pair.from)
    return () => { if (e.playing) e.toggle(); e.close(); engine.current = null; setPlaying(false); v.playbackRate = 1 }
  }, [mode, pair, length, !!known])
  useEffect(() => { if (engine.current) engine.current.rate = rate }, [rate])
  const play = () => { if (mode === 'play') engine.current?.toggle(); else { const v = vb.current!; if (v.paused) void v.play().catch(() => {}); else v.pause() } }
  const show = (m: 'mark' | 'play') => { vb.current?.pause(); setNo(null); setMode(m) }

  const keys = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || !length) return
    const el = e.target as HTMLElement, by = e.key === 'ArrowRight' || e.key === '.' ? 1 : e.key === 'ArrowLeft' || e.key === ',' ? -1 : 0
    if (by) { if (el.closest('[role=radiogroup]')) return; if (mode === 'play') engine.current?.step(by); else if (e.shiftKey) hop(by); else step(by) }
    else if (e.key === ' ' && !el.closest('button')) play()
    else if (e.key === 'Enter' && mode === 'mark' && !el.closest('button')) put()
    else return
    e.preventDefault()
  }
  const { parts, all } = times(tele.t, marks), odd = parts.find(strange), both = marks.length > 1, name = nameOf(slot.post)
  const ask = spot.at === 0 ? 'Stop where the kart crosses the line and the lap begins' : spot.at === 1 ? 'Stop where it crosses the line again' : `Stop in ${spot.name}, ${film ? 'where your picture is' : 'at its middle'}`
  const speed = <Segmented label="Speed" options={[{ value: '1', label: '1×' }, { value: '0.5', label: '½×' }, { value: '0.25', label: '¼×' }]} value={String(rate) as '1'} onChange={(r) => setRate(Number(r))} />
  const but = (icon: Parameters<typeof Icon>[0]['name'], label: string, on: () => void) => <button type="button" class="k-icon-btn" aria-label={label} title={label} disabled={!length} onClick={on}><Icon name={icon} size={20} /></button>
  const hopper = (s: number, label: string) => <button type="button" class="plain-hop tnum" aria-label={label} title={label} disabled={!length} onClick={() => hop(s)}>{s > 0 ? '+' : '−'}{Math.abs(s)} s</button>
  if (bad) return <div class="plain-bad" role="alert"><Icon name="warning-circle" size={28} /><p>{bad}</p></div>
  return (
    <div class="plain" tabIndex={-1} autofocus onKeyDown={keys}>
      <div class="plain-stage" data-theme="dark">
        <figure class="plain-pic">{film ? <Mine key={film.url} v={film} name={name} el={va} onBad={() => setDead(true)} onHere={() => guided.current()} /> : <Where tele={tele} put={dot} at={mode === 'mark' ? spot.at : pair?.from ?? 0} />}
          <figcaption>{name}{mode === 'mark' ? <b>{spot.name}</b> : null}</figcaption></figure>
        <figure class="plain-pic" data-turn={turn}><video ref={vb} src={url} preload="auto" muted playsInline disablePictureInPicture disableRemotePlayback aria-label={title} onLoadedMetadata={loaded} onError={() => void whyNoPicture(file, length > 0).then(setBad)} />
          <figcaption><span>{title}</span>{mode === 'play' ? <b>Lined up by you</b> : null}</figcaption>
          <button type="button" class="k-icon-btn on-media plain-turn" aria-label="Turn the picture" title="Turn the picture" onClick={() => setTurn((turn + 1) % 4 as 0)}><Icon name="arrow-counter-clockwise" size={20} /></button></figure>
      </div>
      {mode === 'mark' ? <>
        <p class="plain-ask" role="status">{ask}</p>
        <div class="plain-bar"><input type="range" min={0} max={length || 1} step="any" value={t} disabled={!length} aria-label="Place in the video" aria-valuetext={clock(t)} onInput={(e) => { vb.current?.pause(); seek(Number(e.currentTarget.value)) }} />
          {length ? marks.map((m) => <i key={m.id} style={{ '--x': m.t / length }} aria-hidden="true" />) : null}</div>
        <div class="plain-row"><span class="plain-now tnum">{clock(t)}</span><div class="plain-keys">{hopper(-10, 'Ten seconds back')}{hopper(-1, 'One second back')}{but('caret-left', 'One frame back', () => step(-1))}{but(playing ? 'pause' : 'play', playing ? 'Pause' : 'Play', play)}{but('caret-right', 'One frame on', () => step(1))}{hopper(1, 'One second on')}{hopper(10, 'Ten seconds on')}</div>{speed}</div>
        <div class="plain-spots" role="group" aria-label="Places to mark">{spots.map((s) => { const on = marks.some((m) => m.id === s.id); return <button key={s.id} type="button" class="k-chip" aria-pressed={s.id === spot.id} aria-label={`${s.name}${on ? ', marked' : ''}`} onClick={() => goTo(s)}>{on ? <Icon name="check" size={16} /> : null}{s.name}</button> })}</div>
        {no ? <p class="plain-no" role="alert">{no}</p> : null}
        <div class="plain-do">
          <button type="button" class={`k-btn big ${both ? '' : 'primary'}`} disabled={!length} onClick={put}>{here ? `Move ${spot.name} here` : `${spot.name} is here`}</button>
          {here ? <button type="button" class="k-icon-btn" aria-label={`Remove ${spot.name}`} title={`Remove ${spot.name}`} onClick={drop}><Icon name="trash" size={20} /></button> : null}
          {both ? <button type="button" class="k-btn big primary" onClick={() => show('play')}><Icon name="play" size={20} fill />Play both</button> : null}
        </div>
      </> : <>
        <div class="plain-bar"><input ref={bar} type="range" min={pair?.from ?? 0} max={pair?.to ?? 1} step="any" aria-label="Place on the lap" onInput={(e) => engine.current?.seek(Number(e.currentTarget.value))} /></div>
        <div class="plain-row"><span class="plain-now tnum" ref={said} /><div class="plain-keys">{but('caret-left', 'One frame back', () => engine.current?.step(-1))}<button type="button" class="k-btn primary" disabled={!length} onClick={play}><Icon name={playing ? 'pause' : 'play'} size={20} fill />{playing ? 'Pause' : 'Play'}</button>{but('caret-right', 'One frame on', () => engine.current?.step(1))}{but(loud ? 'speaker-high' : 'speaker-slash', loud ? 'Sound off' : 'Sound of the video', () => setLoud(!loud))}</div>{speed}</div>
        <div class="plain-do"><button type="button" class="k-btn" onClick={() => show('mark')}><Icon name="pencil-simple" size={20} />Change the marks</button></div>
      </>}
      {both ? <table class="plain-times"><caption>Time between your marks</caption>
        <thead><tr><th scope="col">From, to</th><th scope="col">Video</th><th scope="col">{name}</th></tr></thead>
        <tbody>{[...parts, ...(all ? [all] : [])].map((b, i) => <tr key={i} class={b === all ? 'all' : ''}><th scope="row">{nameIt(b.from)} to {nameIt(b.to)}</th><td>{b.s.toFixed(2)} s <small>{offSays(b.off)}</small></td><td>{b.mine.toFixed(2)} s</td></tr>)}</tbody></table> : null}
      {odd ? <p class="plain-no">{nameIt(odd.from)} to {nameIt(odd.to)} is far from your own time. Is it one lap, on this track?</p> : null}
      <p class="k-meta plain-foot">{both ? '±: one frame, and what we allow for the hand: 0.05 s at the line, 0.2 s in a corner. ' : ''}{length && length < tele.t[tele.t.length - 1]! ? 'This video is shorter than your lap: mark any two places it shows. ' : ''}{cut ? 'The end of this file is missing, so its last part can’t be shown. ' : ''}{frames?.uneven ? 'Its frame rate varies; each step is one real frame. ' : ''}The video stays on this device and isn’t kept here. Your marks are, in this browser.</p>
    </div>
  )
}
/** Where my lap has no film: its line, and the place on it. */
function Where(props: { tele: LapTelemetry; at: number; put: MutableRef<(f: number) => void> }) {
  const [f, set] = useState(props.at)
  useEffect(() => { props.put.current = set; return () => { props.put.current = () => {} } }, [])
  return <TrackArt line={props.tele} at={f} label="Where you are on the track" />
}

/** The sheet, for a file that was chosen. */
export async function openPlain(slot: Slot, file: File): Promise<void> {
  try {
    const [tele, whole, outline] = await Promise.all([telemetryFor(slot), slot.local || slot.whole ? slot.post : api.post(slot.key).catch(() => slot.post), outlineFor([slot])])
    await openSheet({ title: 'Line up a video', kind: 'wide', class: 'plain-sheet', tall: 0.94 }, () => <Plain slot={{ ...slot, post: whole }} tele={tele} outline={outline} file={file} />)
  } catch (e) { console.warn('[plain]', e); toast('This lap couldn’t be read. Try again.', { bad: true }) }
}
