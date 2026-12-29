// My lap beside a video that has no telemetry (WEB-286): a helmet camera's, a phone's. The marking sheet and its player, a chunk of its own that no
// comparison loads. The video is stopped where the kart crosses the line and, if one likes, in the corners, beside my own picture of the same place;
// then the two go in step by place (plain.ts), on the player's engine. It never becomes a lap: nothing here reaches the studio, a post or a board. What came out can be sent as a film of both (plainClip.ts).
import { inWords } from '../kit/inWords'
import type { MutableRef } from 'preact/hooks'
import { Fragment } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { Segmented } from '../kit/controls'
import { openSheet } from '../kit/Sheet'
import { TrackArt } from '../kit/TrackArt'
import { toast } from '../kit/toast'
import { api } from '../social/api'
import { FPS } from '../social/clipSync'
import type { LapTelemetry, Track } from '../social/contracts'
import { atFraction } from '../social/maths'
import { plainText } from '../social/outside'
import { useMedia } from '../social/ui'
import { SAFARI } from '../video/pictured'
import { useFilm } from '../video/reels'
import { SeamFilm, tells, type Film } from '../video/seam'
import { askCompare } from './ask'
import { ElementEngine } from './elementEngine'
import { nameOf } from './names'
import { type PlainMark, type Spot, apart, frameOf, offSays, paired, refuse, sorted, strange, timeAt, times, tookOf, worst } from './plain'
import { cutShort, whyNoPicture } from './plainFile'
import { type Part, byName, orderOf, readPart, told } from './plainParts'
import { keep, keptFor, lapId } from './plainKept'
import type { Slot } from './store'
import { outlineFor, telemetryFor } from './storeLaps'
import type { CompareClip } from './types'
import './PlainSheet.css'

/** A frame's length where the file does not say it: no camera is slower. */
const UNTOLD_S = 1 / 24, SHORT_S = 1
const clock = (s: number): string => { const c = Math.max(0, Math.floor(s * 100 + 1e-6)), m = Math.floor(c / 6000); return `${m}:${((c % 6000) / 100).toFixed(2).padStart(5, '0')}` }

/** A film in the sheet: one <video>, or two where it runs over into the next file. */
function Pic(props: { url: string; next?: { url: string; at: number } | undefined; label: string; el: MutableRef<Film | null>; onBad: (i: 0 | 1) => void; onHere: (first: HTMLVideoElement) => void }) {
  const { next, el } = props, one = useRef<HTMLVideoElement>(null), two = useRef<HTMLVideoElement>(null), src = useFilm(props.url, one), here = useRef(props.onHere)
  here.current = props.onHere
  useLayoutEffect(() => {
    const first = one.current!, seam = two.current ? new SeamFilm([first, two.current], next!.at) : null, all = [first, two.current].flatMap((x) => x ?? []), f = (el.current = seam ?? first), on = () => here.current(first)
    f.addEventListener('loadedmetadata', on)
    return () => { f.removeEventListener('loadedmetadata', on); seam?.close(); el.current = null; for (const x of all) { x.pause(); x.removeAttribute('src'); x.load() } }
  }, [])
  const a = { preload: 'auto', muted: true, playsInline: true, disablePictureInPicture: true, disableRemotePlayback: true } as const
  return <><video {...a} ref={one} src={src} onError={() => props.onBad(0)} aria-label={props.label} />{next ? <video {...a} ref={two} class="off" src={next.url} onError={() => props.onBad(1)} aria-hidden="true" /> : null}</>
}

function Plain(props: { slot: Slot; tele: LapTelemetry; outline: Track['outline']; files: readonly Part[] }) {
  const { slot, tele, files } = props, many = files.length > 1, id = lapId(slot.post), title = useMemo(() => titleOf(files), [files]), size = files.reduce((n, p) => n + p.file.size, 0)
  const was = useMemo(() => keptFor(id).find((k) => k.name === title && k.size === size), [])
  const [marks, setMarks] = useState<PlainMark[]>(was?.marks ?? []), [turn, setTurn] = useState(was?.turn ?? 0), [mode, setMode] = useState<'mark' | 'play'>((was?.marks.length ?? 0) > 1 && !times(tele.t, was!.marks).parts.some(apart) ? 'play' : 'mark')
  const [corners, setCorners] = useState<Spot[]>([]), spots = useMemo((): Spot[] => [{ id: 'start', name: 'Start', at: 0 }, ...corners, { id: 'finish', name: 'Finish', at: 1 }], [corners]), nameIt = (k: string): string => spots.find((s) => s.id === k)?.name ?? k.toUpperCase()
  const [at, setAt] = useState('start'), spot = spots.find((s) => s.id === at) ?? spots[0]!, here = marks.find((m) => m.id === spot.id)
  const [t, setT] = useState(0), [length, setLength] = useState(0), [playing, setPlaying] = useState(false), [rate, setRate] = useState(1), [loud, setLoud] = useState(false), [no, setNo] = useState<string | null>(null), [bad, setBad] = useState<string | null>(null)
  const [cut, setCut] = useState(false), uneven = files.some((p) => p.frames?.uneven)
  // Where each file begins in the whole film, and when each of its pictures does.
  const { from, known } = useMemo(() => {
    const from: number[] = [], all: number[] = []
    let at = 0
    for (const p of files) { from.push(at); if (p.frames) for (const t of p.frames.starts) all.push(at + t); at += p.len }
    return { from, known: files.every((p) => (p.frames?.starts.length ?? 0) > 1) ? all : null }
  }, [files]), partAt = (s: number): number => { let k = 0; while (k < from.length - 1 && s >= from[k + 1]! - 1e-6) k++; return k }
  /** The file that is loaded, with the one after it. */
  const [base, setBase] = useState(0), begins = from[base]!
  const va = useRef<Film | null>(null), vb = useRef<Film | null>(null), box = useRef<HTMLDivElement>(null), size_ = useRef([16, 9]), off = useRef(0), [ready, setReady] = useState(-1), engine = useRef<ElementEngine | null>(null), bar = useRef<HTMLInputElement>(null), said = useRef<HTMLSpanElement>(null), dot = useRef<(f: number) => void>(() => {})
  const [dead, setDead] = useState(false), { media } = useMedia(slot.post), film = dead || media?.state !== 'ready' ? null : media.video ?? null
  const urls = useMemo(() => files.map((p) => URL.createObjectURL(p.file)), [files]), url = urls[base]!
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls])
  useEffect(() => {
    let live = true
    void Promise.all(files.map((p) => cutShort(p.file))).then((all) => { if (live) setCut(all.some((is) => is)) })
    askCompare({ laps: [tele], ref: 0, outline: props.outline }).then((a) => { if (live) setCorners(a.corners.map((c) => ({ id: `c${c.n}`, name: `C${c.n}`, at: c.apex }))) }, () => { /* the line alone, then */ })
    return () => { live = false }
  }, [])
  const took = useMemo(() => tookOf(tele.t, marks), [marks]), refs = useMemo(() => files.map(({ file: f }) => ({ name: f.name, size: f.size, lastModified: f.lastModified })), [files])
  // The place that is asked for is in sight in its row.
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => { row.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [at, corners])
  const stored = useRef(!!was), bare = useRef(!!was?.bare)
  useEffect(() => { if (marks.length || stored.current) { stored.current = true; keep({ lap: id, name: title, size, turn: turn as 0, marks, ...(slot.local ? {} : { post: slot.key, who: slot.post.mine ? 'You' : slot.post.author.name, track: slot.post.track.name, lapS: slot.post.lapTimeS, files: refs }), ...(took ? { took: [took.s, took.off] as [number, number] } : {}), ...(bare.current ? { bare: true as const } : {}) }) } }, [marks, turn])
  // Two marks are work: the film stays here with them, where there is room, and is not asked for again (SRV-104.44).
  const put_ = useRef(false)
  useEffect(() => { if (took && !slot.local && !put_.current && !bare.current) { put_.current = true; void import('../app/KeepFilm').then((m) => m.keepAgain(files.map((p) => ({ name: p.file.name, file: p.file })), { out: () => { bare.current = true; const k = keptFor(id).find((x) => x.name === title && x.size === size); if (k) keep({ ...k, bare: true }) } })).catch((e) => console.warn('[plain] not kept:', e)) } }, [!!took])

  // ---- the video while it is marked ----
  // `aim`: which picture was asked for; `creep`: it is on its way by playing up to it.
  const want = useRef<number | null>(null), shown = useRef<number | null>(null), last = useRef(-1), aim = useRef<number | null>(null), creep = useRef<(() => void) | null>(null), going = useRef(false)
  const pump = () => {
    const v = vb.current, t = want.current
    if (!v || t === null || !(v.duration > 0) || (!creep.current && v.seeking)) return
    const k = partAt(t), at = partAt(off.current)
    if (k !== at && k !== at + 1) return   // another file is on its way
    creep.current?.()
    v.currentTime = t - off.current
    want.current = null
    if (going.current) { going.current = false; void v.play().catch(() => {}) }
  }
  const now = (): number => want.current ?? shown.current ?? (vb.current?.currentTime ?? 0) + off.current
  /** Sent to one of the last pictures before a whole one, Chrome shows that one instead: in films whose pictures are not stored in their order, as a
   *  phone's are (WEB-313, up to two pictures too late). It gets there by playing: from a few before, slowly, until the right one is on. */
  const creepTo = (k: number) => {
    const v = vb.current!, muted = v.muted, r = v.playbackRate, o = off.current, half = Math.min(60, (((known![k + 1] ?? known![k]! + 1 / 30) - known![k]!) / 2 / 0.25) * 1000), first = Math.max(k - 4, frameOf(known!, from[partAt(known![k]!)]!))
    let on = true
    const end = () => { if (!on) return; on = false; clearTimeout(late); creep.current = null; v.pause(); v.muted = muted; v.playbackRate = r; if (want.current === null && shown.current !== null) setT(shown.current) }, late = setTimeout(end, 3000)
    creep.current = end
    v.muted = true
    v.addEventListener('seeked', () => {
      if (!on) return
      v.playbackRate = 0.25
      void v.play().catch(end)
      const look: VideoFrameRequestCallback = (_, m) => { if (!on) return; if (m.mediaTime + o >= known![k]! - 0.002) setTimeout(end, half); else v.requestVideoFrameCallback(look) }   // told of as it comes: stopped at once, the one before it is back
      v.requestVideoFrameCallback(look)
    }, { once: true })
    v.currentTime = known![first]! + 0.001 - o
  }
  /** Into the middle of the frame that is on at `s`, so that no rounding shows its neighbour. */
  const seek = (s: number) => {
    const to = Math.min(Math.max(0, s), Math.max(0, length - 0.001))
    if (known) { const k = frameOf(known, to), end = known[k + 1] ?? known[k]! + UNTOLD_S; want.current = (known[k]! + Math.min(end, length || end)) / 2; aim.current = k } else want.current = to
    shown.current = null
    const k = partAt(want.current)
    if (k !== base && k !== base + 1) setBase(k)
    setT(want.current)
    pump()
  }
  /** The film stands where nobody went: -Infinity, or when that was said, ms. */
  const guess = useRef<number | null>(null)
  const step = (n: number) => { guess.current = null; vb.current?.pause(); if (known) seek(known[Math.min(known.length - 1, Math.max(0, frameOf(known, now()) + n))]!); else seek(now() + n / 30) }
  const hop = (s: number) => { guess.current = null; vb.current?.pause(); seek(now() + s) }
  const goTo = (s: Spot, all = marks) => {
    setAt(s.id)
    setNo(null)
    vb.current?.pause()
    const own = all.find((m) => m.id === s.id)?.t, there = own ?? timeAt(tele.t, all, s.at)
    if (there !== null) seek(there)
    // Where the other lap would be by then: marked as it stood, their time came back as one's own, and was believed (SRV-101).
    // In a corner between the two crossings it is one's own lap already, and the pictures are held against each other: there it stood in the way of who saw that they fit (SRV-104.44).
    guess.current = own === undefined && all.length && (s.at === 0 || s.at === 1 || !tookOf(tele.t, all)) ? -Infinity : null
  }
  const put = () => {
    const v = vb.current
    if (!v) return
    v.pause()
    // The picture that is on, by what the browser tells of it: that one is marked, whatever was asked for.
    const at = shown.current ?? v.currentTime + off.current, k = known ? frameOf(known, at + 0.001) : 0, begins = known ? known[k]! : at
    // Where a file was cut short the browser goes on showing the last picture it has: what is not seen is not marked.
    if (v.seeking || creep.current || want.current !== null || v.readyState < 2 || (cut && tells(v) && Math.abs(last.current - begins) > 0.05)) return setNo('There is no picture here. Wait a moment, or go to another place.')
    if (guess.current !== null) {
      // A press that is held or doubled is not a second one.
      const since = performance.now() - guess.current
      if (since < 700) return
      if (guess.current < 0) { guess.current = performance.now(); return setNo(`This is only where ${mine ? 'your other lap' : name} would be by now. Go to where the kart in this video ${spot.at === 0 || spot.at === 1 ? 'crosses the line' : `is in ${spot.name}`}, then press again.`) }
      guess.current = null
    }
    const why = refuse(marks, spot, begins, nameIt)
    if (why) return setNo(why)
    const frame = known ? (known[k + 1] ?? begins + UNTOLD_S) - begins : UNTOLD_S, all = sorted([...marks.filter((m) => m.id !== spot.id), { id: spot.id, at: spot.at, t: begins, frame }])
    setMarks(all)
    setNo(null)
    const free = spots.filter((s) => !all.some((m) => m.id === s.id)), next = (spot.at === 0 || spot.at === 1 ? free.find((s) => s.at === 0 || s.at === 1) : undefined) ?? free.find((s) => s.at > spot.at) ?? free[0]
    if (next && !here) goTo(next, all)
  }
  const drop = () => { setMarks(marks.filter((m) => m.id !== spot.id)); setNo(null) }
  const loaded = (first: HTMLVideoElement) => {
    const v = vb.current!, file = files[base]!.file
    // A video written as it was filmed (a browser's own recorder) knows its length only once it has been to its end.
    if (v.duration === Infinity) { v.addEventListener('durationchange', () => loaded(first), { once: true }); v.currentTime = 1e7; return }
    if (!first.videoWidth) return void whyNoPicture(file).then(setBad)
    const all = many ? from[from.length - 1]! + files[files.length - 1]!.len : Math.max(v.duration, files[0]!.len)   // Chrome may leave the last picture's own time out
    if (all < SHORT_S) return setBad(`This video is ${all.toFixed(1)} s long: too short to line up.`)
    off.current = begins
    size_.current = [first.videoWidth, first.videoHeight]
    setLength(all)
    setReady(base)
    pump()
  }
  // Before the slider can be used, not a moment after: a drag made in between was thrown back to the start (WEB-343).
  useLayoutEffect(() => { if (length && mode === 'mark') { if (here || marks.length) goTo(spot); else seek(0) } }, [length, mode, !!known])
  useEffect(() => {
    const v = vb.current
    if (!v || mode !== 'mark') return
    let live = true
    const tell = () => { if (live && !v.seeking && !creep.current && want.current === null) setT(v.currentTime + off.current) }
    const next: VideoFrameRequestCallback = (_, m) => {
      if (!live) return
      last.current = m.mediaTime + off.current
      // Sent on before its picture was on, Safari still tells of that one (SRV-68): the next step went on from there, a second back or at the end.
      if (v.seeking && (SAFARI || Math.abs(m.mediaTime - v.currentTime) > 0.25)) return void v.requestVideoFrameCallback(next)
      shown.current = last.current
      const k = aim.current
      if (!v.paused) tell()
      else if (known && k !== null && want.current === null && !creep.current && frameOf(known, shown.current + 0.001) > k) { aim.current = null; creepTo(k) }
      v.requestVideoFrameCallback(next)
    }
    if (tells(v)) v.requestVideoFrameCallback(next)
    // What the way to a picture does (creepTo) is not the reader's playing and stopping; its pause is told of a moment after.
    let still = v.paused
    setPlaying(!still || going.current)   // another file's <video> tells nothing of what the last one did
    const on = [['seeked', () => { pump(); tell() }], ['timeupdate', tell], ['play', () => { if (creep.current) return; still = false; aim.current = null; setPlaying(true) }],
      ['pause', () => { if (still || creep.current) return; still = true; setPlaying(false); if (want.current === null && !v.seeking) seek(v.currentTime + off.current) }],
      ['ended', () => { const k = base + 2; if (k < files.length) { going.current = true; seek(from[k]!) } }]] as const
    for (const [k, f] of on) v.addEventListener(k, f)
    v.playbackRate = rate
    return () => { live = false; creep.current?.(); for (const [k, f] of on) v.removeEventListener(k, f) }
  }, [mode, length, known, rate, base])
  useEffect(() => { if (vb.current && mode === 'mark') vb.current.muted = !loud; if (engine.current) engine.current.sound = loud ? 'b' : 'off' }, [loud, mode, base])

  // ---- my own picture of the place that is marked ----
  const guide = () => { if (mode === 'mark') { if (va.current && film) va.current.currentTime = atFraction(film.t, spot.at) + 0.001; dot.current(spot.at) } }
  const guided = useRef(guide)
  guided.current = guide
  useEffect(() => guided.current(), [spot.id, spot.at, mode, film?.url])

  // ---- both, in step ----
  // The file my first mark is in and the one after it are played; a lap over three files is not.
  const ends = sorted(marks), start = ends.length ? partAt(ends[0]!.t) : 0, far = ends.length > 1 && partAt(ends[ends.length - 1]!.t) > start + 1
  /** Play was pressed before the file the lap begins in was there. */
  const early = useRef(false)
  const pair = useMemo(() => paired(tele.t, film?.t ?? tele.t, marks), [marks, film])
  const paint = (f: number) => {
    if (bar.current) { bar.current.value = String(f); inWords(bar.current, `${Math.round(100 * f)}% of the lap`) }
    if (said.current) said.current.textContent = `${Math.round(f * 100)}% of the lap`
    dot.current(f)
  }
  useEffect(() => {
    const v = vb.current
    if (mode !== 'play' || !pair || !v || !length || far) return
    if (base !== start) return setBase(start)
    if (ready !== base) return
    creep.current?.()
    const clip = (url_: string, w: number, h: number, fps: number, s: readonly number[]): CompareClip => ({ id: url_, name: '', url: url_, width: w, height: h, fps, t: s }), tb = pair.tb.map((s) => s - off.current), fps = known ? (known.length - 1) / (known[known.length - 1]! - known[0]!) : 30
    want.current = null
    const e = new ElementEngine({ stage: box.current!, a: film ? clip(film.url, film.width, film.height, film.fps ?? FPS, pair.ta) : null, b: clip(url, size_.current[0]!, size_.current[1]!, fps, tb), va: film ? va.current : null, vb: v, ta: pair.ta, tb },
      { moved: paint, aimed: paint, shown: () => {}, playing: setPlaying })
    engine.current = e
    e.loops = false
    e.rate = rate
    e.sound = loud ? 'b' : 'off'
    e.keep([pair.from, pair.to])
    e.seek(pair.from)
    if (early.current) e.toggle()
    early.current = false
    return () => { if (e.playing) e.toggle(); e.close(); engine.current = null; setPlaying(false); v.playbackRate = 1 }
  }, [mode, pair, length, !!known, base, ready])
  useEffect(() => { if (engine.current) engine.current.rate = rate }, [rate])
  const play = () => { if (mode === 'play') { if (engine.current) engine.current.toggle(); else early.current = !early.current } else { guess.current = null; const v = vb.current!; if (v.paused) void v.play().catch(() => {}); else v.pause() } }
  const show = (m: 'mark' | 'play') => { early.current = false; vb.current?.pause(); setNo(null); setMode(m) }

  const keys = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || !length) return
    const el = e.target as HTMLElement, by = e.key === 'ArrowRight' || e.key === '.' ? 1 : e.key === 'ArrowLeft' || e.key === ',' ? -1 : 0
    if (by) { if (el.closest('[role=radiogroup]')) return; if (mode === 'play') engine.current?.step(by); else if (e.shiftKey) hop(by); else step(by) }
    else if (e.key === ' ' && !el.closest('button')) play()
    else if (e.key === 'Enter' && mode === 'mark' && !el.closest('button')) { if (!e.repeat) put() }
    else return
    e.preventDefault()
  }
  const { parts, all } = times(tele.t, marks), odd = parts.find(strange), both = marks.length > 1, name = nameOf(slot.post), mine = slot.post.mine, whose = mine ? 'your' : `${name}’s`
  const ask = spot.at === 0 ? 'Stop at the first picture where the line is gone under the kart, as the lap begins' : spot.at === 1 ? 'Stop at the same picture a lap later: the first where the line is gone' : `Stop in ${spot.name}, ${film ? `where ${whose} picture is` : 'at its middle'}`
  const speed = <Segmented label="Speed" options={[{ value: '1', label: '1×' }, { value: '0.5', label: '½×' }, { value: '0.25', label: '¼×' }]} value={String(rate) as '1'} onChange={(r) => setRate(Number(r))} />
  const but = (icon: Parameters<typeof Icon>[0]['name'], label: string, on: () => void) => <button type="button" class="k-icon-btn" aria-label={label} title={label} disabled={!length} onClick={on}><Icon name={icon} size={20} /></button>
  const hopper = (s: number, label: string) => <button type="button" class="plain-hop tnum" aria-label={label} title={label} disabled={!length} onClick={() => hop(s)}>{s > 0 ? '+' : '−'}{Math.abs(s)} s</button>
  const halfway = [...corners].sort((a, b) => Math.abs(a.at - 0.5) - Math.abs(b.at - 0.5))[0]?.name
  const lost = both ? worst(parts) : null, slow = took ? took.d : 0, plainly = took && Math.abs(slow) <= took.off
  const result = took && !odd ? <p class="plain-took" role="status"><b class="tnum">{took.s.toFixed(2)} s</b> <span class="tnum">{plainly ? `As quick as ${mine ? 'your' : `${name}’s`} ${took.mine.toFixed(2)} s, as far as a hand can tell` : `${Math.abs(slow).toFixed(2)} s ${slow > 0 ? 'slower' : 'quicker'} than ${mine ? 'your' : `${name}’s`} ${took.mine.toFixed(2)} s`}</span></p> : null, sure = took && !odd ? <p class="k-meta plain-sure">{`By hand, so it may be ${took.off.toFixed(2)} s more or less. `}{!lost ? `Where it went: mark one corner about halfway${halfway ? `, ${halfway}` : ''}. It says which half cost more; much nearer a hand can’t tell.` : mode === 'mark' ? '' : lost.sure ? `Most was lost from ${nameIt(lost.at.from)} to ${nameIt(lost.at.to)}: ${(lost.at.s - lost.at.mine).toFixed(2)} s.` : `Where it went can’t be told for certain by hand. Perhaps from ${nameIt(lost.at.from)} to ${nameIt(lost.at.to)}: ${(lost.at.s - lost.at.mine).toFixed(2)} s, and that is ${offSays(lost.at.off)} s.`}</p> : null
  const can = files.every((p) => p.frames)   // what the clip is made with reads MP4 and MOV
  const send = took && !odd && !far && length && can ? <button type="button" class="k-btn big" onClick={(e) => { vb.current?.pause(); if (engine.current?.playing) engine.current.toggle(); const from_ = e.currentTarget; void import('./PlainSend').then((m) => m.send(from_, { slot, tele, outline: props.outline, marks, took, files, from, size: size_.current as [number, number], turn }), (x) => { console.error(x); toast("This didn't load. Check the connection and try again.", { bad: true }) }) }}><Icon name="paper-plane-tilt" size={20} />{mine ? 'A film of both' : `Send ${name} a film of both`}</button> : null
  if (bad) return <div class="plain-bad" role="alert"><Icon name="warning-circle" size={28} /><p>{bad}</p></div>
  return (
    <div class="plain" tabIndex={-1} autofocus onKeyDown={keys}>
      <div ref={box} class="plain-stage" data-theme="dark">
        <figure class="plain-pic">{film ? <Pic key={film.url} url={film.url} next={film.next} label={`${name}: the lap's video`} el={va} onBad={() => setDead(true)} onHere={() => guided.current()} /> : <Where tele={tele} put={dot} at={mode === 'mark' ? spot.at : pair?.from ?? 0} />}
          <figcaption>{name}{mode === 'mark' ? <b>{spot.name}</b> : null}</figcaption></figure>
        <figure class="plain-pic" data-turn={turn}><Pic key={base} url={url} next={urls[base + 1] ? { url: urls[base + 1]!, at: files[base]!.len } : undefined} label={title} el={vb} onHere={loaded} onBad={(i) => void whyNoPicture(files[base + i]!.file, length > 0 && !many).then((why) => setBad(many ? `${plainText(files[base + i]!.file.name).slice(0, 80)}: ${why}` : why))} />
          <figcaption><span>{title}</span>{mode === 'play' ? <b>Lined up by you</b> : null}</figcaption>
          <button type="button" class="k-icon-btn on-media plain-turn" aria-label="Turn the picture" title="Turn the picture" onClick={() => setTurn((turn + 1) % 4 as 0)}><Icon name="arrow-counter-clockwise" size={20} /></button></figure>
      </div>
      {result}
      {mode === 'mark' ? <Fragment key="mark">
        <p class="plain-ask" role="status">{ask}{took ? null : <small>Start and Finish are enough for the lap time.</small>}</p>
        <div class="plain-bar"><input type="range" min={0} max={length || 1} step="any" value={t} disabled={!length} aria-label="Place in the video" aria-valuetext={clock(t)} onInput={(e) => { guess.current = null; vb.current?.pause(); seek(Number(e.currentTarget.value)) }} />
          {length ? marks.map((m) => <i key={m.id} style={{ '--x': m.t / length }} aria-hidden="true" />) : null}{length ? from.slice(1).map((s) => <i key={s} class="seam" style={{ '--x': s / length }} aria-hidden="true" />) : null}</div>
        <div class="plain-row"><span class="plain-now tnum">{clock(t)}</span><div class="plain-keys">{hopper(-10, 'Ten seconds back')}{hopper(-1, 'One second back')}{but('caret-left', 'One frame back', () => step(-1))}{but(playing ? 'pause' : 'play', playing ? 'Pause' : 'Play', play)}{but('caret-right', 'One frame on', () => step(1))}{hopper(1, 'One second on')}{hopper(10, 'Ten seconds on')}</div>{speed}</div>
        <div class="plain-spots" role="group" aria-label="Places to mark" ref={row}>{spots.map((s) => { const on = marks.some((m) => m.id === s.id); return <button key={s.id} type="button" class="k-chip" aria-pressed={s.id === spot.id} aria-label={`${s.name}${on ? ', marked' : ''}`} onClick={() => goTo(s)}>{on ? <Icon name="check" size={16} /> : null}{s.name}</button> })}</div>
        {no ? <p class="plain-no" role="alert">{no}</p> : null}
        <div class="plain-do">
          <button type="button" class={`k-btn big ${both ? '' : 'primary'}`} disabled={!length} onClick={put}>{here ? `Move ${spot.name} here` : `${spot.name} is here`}</button>
          {here ? <button type="button" class="k-icon-btn" aria-label={`Remove ${spot.name}`} title={`Remove ${spot.name}`} onClick={drop}><Icon name="trash" size={20} /></button> : null}
          {both && !far && !parts.some(apart) ? <button type="button" class="k-btn big primary" onClick={() => show('play')}><Icon name="play" size={20} fill />Play both</button> : null}
          {send}
        </div>
      </Fragment> : <Fragment key="play">
        <div class="plain-bar"><input ref={bar} type="range" min={pair?.from ?? 0} max={pair?.to ?? 1} step="any" aria-label="Place on the lap" onInput={(e) => engine.current?.seek(Number(e.currentTarget.value))} /></div>
        <div class="plain-row"><span class="plain-now tnum" ref={said} /><div class="plain-keys">{but('caret-left', 'One frame back', () => engine.current?.step(-1))}<button type="button" class="k-btn primary" disabled={!length} onClick={play}><Icon name={playing ? 'pause' : 'play'} size={20} fill />{playing ? 'Pause' : 'Play'}</button>{but('caret-right', 'One frame on', () => engine.current?.step(1))}{but(loud ? 'speaker-high' : 'speaker-slash', loud ? 'Sound off' : 'Sound of the video', () => setLoud(!loud))}</div>{speed}</div>
        <div class="plain-do"><button type="button" class="k-btn" onClick={() => show('mark')}><Icon name="pencil-simple" size={20} />Change the marks</button>{send}</div>
      </Fragment>}
      {sure}
      {both ? <table class="plain-times"><caption>Time between your marks</caption>
        <thead><tr><th scope="col">From, to</th><th scope="col">Video</th><th scope="col">{name}</th><th scope="col">Slower</th></tr></thead>
        <tbody>{[...parts, ...(all ? [all] : [])].map((b, i) => <tr key={i} class={b === all ? 'all' : ''}><th scope="row">{nameIt(b.from)} to {nameIt(b.to)}</th><td>{b.s.toFixed(2)} s <small>{offSays(b.off)}</small></td><td>{b.mine.toFixed(2)} s</td><td class={Math.abs(b.s - b.mine) <= b.off ? 'near' : ''}>{Math.abs(b.s - b.mine) <= b.off ? '≈ ' : ''}{b.s < b.mine ? '−' : '+'}{Math.abs(b.s - b.mine).toFixed(2)}</td></tr>)}</tbody></table> : null}
      {odd ? <p class="plain-no">{nameIt(odd.from)} to {nameIt(odd.to)} is far from {whose} time. Is it one lap, on this track?</p> : null}
      {far ? <p class="plain-no">Your marks lie in three of the files; two are played at once. Mark places nearer to each other to play both.</p> : null}
      <p class="k-meta plain-foot">{both ? '±: 0.05 s for each mark at the line, 0.2 s for each in a corner, and one picture. ≈: too close for a hand to tell. ' : ''}{length && length < tele.t[tele.t.length - 1]! ? `This video is shorter than ${whose} lap: mark any two places it shows. ` : ''}{cut ? 'The end of this file is missing, so its last part can’t be shown. ' : ''}{took && !can ? 'A film of both can only be made of an MP4 or a MOV. ' : ''}{uneven ? 'Its frame rate varies; each step is one real frame. ' : ''}{many ? `${files.length} files, taken as one film with nothing lost between them. ` : ''}The video stays on this device. Your marks are kept in this browser{slot.local ? '' : ', and the video with them where there is room: Compare has both the next time'}.</p>
    </div>
  )
}
/** Where my lap has no film: its line, and the place on it. */
function Where(props: { tele: LapTelemetry; at: number; put: MutableRef<(f: number) => void> }) {
  const [f, set] = useState(props.at)
  useEffect(() => { props.put.current = set; return () => { props.put.current = () => {} } }, [])
  return <TrackArt line={props.tele} at={f} label="Where you are on the track" />
}

/** What the film is called: by its first file, and how many more there are. */
const titleOf = (parts: readonly Part[]): string => (plainText(parts[0]!.file.name).slice(0, 80) || 'Video') + (parts.length > 1 ? ` +${parts.length - 1}` : '')

/** Several files: as one film where they say so themselves (plainParts.ts), else in the order the reader taps them, or one of them alone. */
function Files(props: { slot: Slot; tele: LapTelemetry; outline: Track['outline']; files: readonly File[]; /** As they were put together before. */ inOrder: boolean }) {
  const { files, inOrder, ...rest } = props, [parts, setParts] = useState<Part[] | null>(null), [film, setFilm] = useState<readonly Part[] | null>(null), [tapped, tap] = useState<readonly number[]>([]), [lost, setLost] = useState<string[]>([])
  useEffect(() => {
    let live = true
    void Promise.all(files.map(readPart)).then((all) => {
      if (!live) return
      const found = all.flatMap((p) => p ?? []), good = inOrder ? found : found.sort((a, b) => byName(a.file, b.file)), order = inOrder && good.length === files.length ? good.map((_, i) => i) : orderOf(good.map(told))
      setLost(files.filter((_, i) => !all[i]).map((f) => plainText(f.name).slice(0, 80)))
      setParts(good)
      if (order) setFilm(order.map((i) => good[i]!))
      // None of them can be read, or one: the sheet says why, or is that one's.
      else if (good.length < 2) setFilm(good.length ? good : [{ file: files[0]!, len: 0, frames: null }])
    })
    return () => { live = false }
  }, [])
  const left = lost.length ? <p class="plain-no">Not a video that can be read: {lost.slice(0, 3).join(', ')}{lost.length > 3 ? `, ${lost.length - 3} more` : ''}.</p> : null
  if (film) return <>{film[0]!.len ? left : null}<Plain {...rest} files={film} /></>
  if (!parts) return <p class="k-meta plain-wait" role="status">Reading {files.length} files…</p>
  return (
    <div class="plain-files">
      <p class="plain-ask">Which comes first?</p>
      <p class="k-meta">The files don’t say whether they are one film. Tap its parts in the order they were filmed, or one file to use it alone.</p>
      {left}
      {parts.map((p, i) => <FileRow key={i} part={p} n={tapped.indexOf(i) + 1} onTap={() => tap(tapped.includes(i) ? tapped.filter((k) => k !== i) : [...tapped, i])} />)}
      <button type="button" class="k-btn big primary wide" disabled={!tapped.length} onClick={() => setFilm(tapped.map((i) => parts[i]!))}>{tapped.length > 1 ? `These ${tapped.length} as one film` : 'Only this file'}</button>
    </div>
  )
}
function FileRow(props: { part: Part; n: number; onTap: () => void }) {
  const { file, len } = props.part, url = useMemo(() => URL.createObjectURL(file), [file]), name = plainText(file.name).slice(0, 80)
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  return <button type="button" class="k-row plain-file" aria-pressed={props.n > 0} aria-label={`${name}, ${clock(len).slice(0, -3)}${props.n ? `, number ${props.n}` : ''}`} onClick={props.onTap}><video src={`${url}#t=0.01`} preload="metadata" muted playsInline aria-hidden="true" tabIndex={-1} /><span class="k-row-what"><b>{name}</b><span class="k-meta tnum">{clock(len).slice(0, -3)}</span></span><i aria-hidden="true">{props.n || ''}</i></button>
}

/** The sheet, for the file or files that were chosen. */
export async function openPlain(slot: Slot, files: readonly File[], inOrder = false): Promise<void> {
  try {
    const [tele, whole, outline] = await Promise.all([telemetryFor(slot), slot.local || slot.whole ? slot.post : api.post(slot.key).catch(() => slot.post), outlineFor([slot])])
    await openSheet({ title: 'Line up a video', kind: 'wide', class: 'plain-sheet', tall: 0.94 }, () => <Files slot={{ ...slot, post: whole }} tele={tele} outline={outline} files={files} inOrder={inOrder} />)
  } catch (e) { console.warn('[plain]', e); toast('This lap couldn’t be read. Try again.', { bad: true }) }
}
