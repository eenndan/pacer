// "Learn this lap" (WEB-120), redesigned by WEB-215: a shared lap one corner a screen, the one the reader loses most in first. Both
// videos, or both lines, go round and round; what is lost there; three facts; what the lap's driver wrote about it. Swipe, keys or the
// buttons turn the screen, and the last one says what was tried. Map, chart and every figure are under "Details". The driver writes the
// notes here: comments pinned to the corner (WEB-107). The figures are the lap page's own (cornerWork.ts). A chunk of its own.

import { EDGE, scrubs } from '../kit/scrub'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRef } from 'preact/hooks'
import { U, kmh, lapTime, metres } from '../app/format'
import ComparePlayer, { type PlayerSide } from '../compare/ComparePlayer'
import { isLevel, lapLevel } from '../compare/level'
import { CompareButton } from '../compare/href'
import type { CompareEngine } from '../compare/types'
import { Segmented, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { Sheet, SheetRow } from '../kit/Sheet'
import { reducedMotion } from '../kit/theme'
import { ago } from '../kit/time'
import { gistAt } from '../community/api/places'
import { api } from './api'
import { askCorners } from './askCorners'
import { FPS, type Clip, type Stretch } from './clipSync'
import { cornerAt } from './CornersLater'
import { COMMENT_MAX, type Comment, type LapPost, type LapTelemetry } from './contracts'
import { M, drawChart, readout } from './draw'
import { GoalButton } from './GoalButton'
import { patchFeed, requestKey } from './kept'
import { LineClip } from './lapCursor'
import type { CornerRow } from './learn'
import './learnLap.css'
import { drawBrakes, drawStretch } from './learnDraw'
import { type Step, factsOf, leadOf, sliceOf, stepsOf } from './lesson'
import type { Walk } from './lessonWork'
import { atFraction, warped } from './maths'
import { MentionInput } from './MentionInput'
import { going, useDraft } from './draft'
import { isChanging, Rewrite, Undo, typing, type Gone } from './Rewrite'
import { type Ref, type Refs, bestBeside, chosen, laidOn, loadRefs, telemetryOf } from './refs'
import { to } from './routes'
import { Canvas } from './plot'
import { Edited, Failed, Later, day, failed, follows, plural, useAsync, Words } from './ui'
const own = () => import('./NoteOfOwn')

const SWIPE = 60   // px sideways, and twice as far as up or down
const SAME_KMH = 0.5   // m/s, 1.8 km/h: speeds nearer than this are not told apart

/** The lap it is held to: the one the address names, or else the reader's quickest here. One's own lap is opened to write on it. */
function mineOf(d: Refs, vs: string | null): Ref | null {
  if (vs) return chosen(d, vs, null).picked
  return d.isMine ? null : d.mine[0] ?? (d.open.sure ? d.open.laps[0] : undefined) ?? null
}

type Work = Walk & { a: LapTelemetry; lap2: LapTelemetry | null; beside: Ref | null }

const sideOf = (post: LapPost | undefined, name: string, t: readonly number[], speed: readonly number[], warp?: number[]): PlayerSide => {
  const v = post?.media?.video
  return { name, t, speed, clip: v ? { id: post!.id, name, url: v.url, poster: post!.media!.posterUrl ?? undefined, width: v.width, height: v.height, fps: v.fps ?? FPS, t: warp ? warped(v.t, warp) : v.t } : null }
}
/** The corner going round: both videos where there is one, else both lines, each lap's dot where it was at the same place. */
function Round(props: { post: LapPost; other: LapPost | undefined; w: Work; row: Step; names: [string, string]; notes: number[]; at: number; onAt: (f: number) => void; clip: MutableRef<Clip | null>; near: boolean }) {
  const { post, other, w, row, names, clip, near } = props, a = w.a, b = w.beside
  const [playing, setPlaying] = useState(false), [rate, setRate] = useState(0.5)
  const engine = clip as MutableRef<CompareEngine | null>, film = !!post.media?.video, lines = useRef<LineClip | null>(null)
  const one = useMemo(() => sideOf(post, names[0], a.t, a.speed), [post, a, names[0]]), two = useMemo(() => (b ? sideOf(other, names[1], b.trace.t, b.trace.speed, b.warp) : null), [other, b, names[1]])
  useLayoutEffect(() => {
    if (film) return
    const l = new LineClip(a.t, props.onAt, setPlaying)
    clip.current = lines.current = l
    return () => { l.close(); clip.current = lines.current = null }
  }, [film, a])
  useEffect(() => { if (lines.current) lines.current.rate = rate }, [rate, film])
  useEffect(() => {
    const l = lines.current
    if (l) { l.stretch = row.part; props.onAt(row.part[0]) }
    if (reducedMotion()) return
    const t = setTimeout(() => { const c = clip.current; if (c && !c.playing) c.toggle() }, 250)
    return () => clearTimeout(t)
  }, [row.n, film, a])
  return (
    <div class="lrn-stage" data-theme="dark">
      {film ? <ComparePlayer a={one} b={two} at={row.part[0]} onPlace={props.onAt} onPlaying={setPlaying} sync={engine} window={row.part} level={lapLevel(post, other ?? (b ? { trace: b.trace } : null))} levelHere={row.levelMs} part={{ name: `C${row.n}`, d: -row.dMs / 1000 }} loop rate={rate} onRate={setRate} chrome="bare" focus={1} view={near ? 'stack' : 'side'} hotkeys={false}
        fallback={<span />} />
        : <button type="button" class="lrn-lines" aria-label={playing ? 'Pause' : 'Play'} onClick={() => clip.current?.toggle()}>
          <Canvas class="lrn-c" deps={[w, row, props.at, props.notes.length]} label={`C${row.n}: ${b ? 'both lines' : 'the line'} through it`}
            draw={(c, s) => drawStretch(c, s, { a, b: w.lap2, offset: w.offset, part: row.part, row, at: props.at, notes: props.notes })} />
          <span class="lrn-key"><span><i />{names[0]} <b>{kmh(atFraction(a.speed, props.at))}</b></span>{w.lap2 ? <span><i class="b" />{names[1]} <b>{kmh(atFraction(w.lap2.speed, props.at))}</b></span> : null}<span>{U.speed}</span></span>
        </button>}
      <div class="lrn-hands">
        <button type="button" class="k-icon-btn on-media" aria-label={playing ? 'Pause' : 'Play'} onClick={() => clip.current?.toggle()}><Icon name={playing ? 'pause' : 'play'} fill size={20} /></button>
        <button type="button" class="k-icon-btn on-media" aria-label={`Speed ${rate}×`} onClick={() => setRate(rate === 1 ? 0.5 : rate === 0.5 ? 0.25 : 1)}><b>{rate === 1 ? '1×' : rate === 0.5 ? '½×' : '¼×'}</b></button>
      </div>
    </div>
  )
}

/** Three figures at a glance: this lap's, and the other's beside each. */
function Three(props: { row: Step; other: string | null }) {
  const { row, other } = props, brake = (m: number | null) => (m === null ? 'None' : metres(m))
  const tile = (what: string, a: string, b: string, unit = '') => <div><dt>{what}</dt><dd>{a}{unit ? <i>{unit}</i> : null}</dd>{other ? <dd class="b" title={other}>{other.split(' ')[0]} {b}</dd> : null}</div>
  return <dl class="lrn-three">{tile('Brakes before apex', brake(row.a.brakeM), brake(row.b.brakeM))}{tile('Slowest point', kmh(row.a.min), kmh(row.b.min), U.speed)}{tile('Exit', kmh(row.a.exit), kmh(row.b.exit), U.speed)}</dl>
}
/** A speed the quicker lap was measured at, where the two are apart. Never a braking point, never a cause (refused, section 16). */
function aim(row: Step, name: string): string | null {
  if (row.dMs > -row.levelMs) return null
  const by = (['min', 'exit', 'entry'] as const).map((k) => ({ k, d: row.a[k] - row.b[k] })).filter((x) => x.d >= SAME_KMH).sort((p, q) => q.d - p.d)[0]
  if (!by) return null
  const v = `${kmh(row.a[by.k])} ${U.speed}`
  return by.k === 'min' ? `${name} never drops under ${v} here. See how near you get.` : by.k === 'exit' ? `${name} leaves at ${v}. See how near you get.` : `${name} arrives at ${v}. See how near you get.`
}
const PHONE = '(max-width: 767px)'

/** Both speeds over the stretch, scrubbed as the lap page's chart is. */
function Speeds(props: { a: LapTelemetry; b: LapTelemetry | null; part: Stretch; row: CornerRow; notes: number[]; at: number; onAt: (f: number) => void; clip: () => Clip | null; film: boolean }) {
  const { a, b, part, row } = props, [from, till] = part, len = till - from
  const lap = useMemo(() => sliceOf(a, part), [a, part]), ref = useMemo(() => b && sliceOf(b, part), [b, part])
  const f = Math.min(1, Math.max(0, (props.at - from) / len)), go = (x: number) => props.onAt(from + Math.min(1, Math.max(0, x)) * len)
  const pins = useMemo(() => props.notes.filter((p) => p >= from && p <= till).map((p) => (p - from) / len), [props.notes, part])
  const brakes = [row.a, ...(b ? [row.b] : [])].map((p, i) => (p.brakeM === null ? null : (row.apex - p.brakeM / (i ? b! : a).lengthM - from) / len))
  const scrub = (e: PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    go((e.clientX - r.left - M.l) / Math.max(1, r.width - M.l - M.r))
  }
  const hand = scrubs(scrub)
  const key = (e: KeyboardEvent) => {
    if (e.key === ' ' && props.film) props.clip()?.toggle()
    else {
      const step = (e.shiftKey ? 10 : 1) / 100, x = { ArrowLeft: f - step, ArrowRight: f + step, Home: 0, End: 1 }[e.key]
      if (x === undefined) return
      go(x)
    }
    e.preventDefault()
  }
  return (
    <div class="lrn-chart" role="slider" tabIndex={0} aria-label="Position in the corner" aria-valuemin={0} aria-valuemax={Math.round(lap.lengthM)}
      aria-valuenow={Math.round(f * lap.lengthM)} aria-valuetext={readout(lap, ref, f)} onKeyDown={key}
      {...hand} onPointerMove={(e) => { if (e.pointerType === 'mouse' && follows(e, props.clip()?.playing)) scrub(e); else hand.onPointerMove(e) }}>
      <Canvas class="lrn-c" deps={[lap, ref, f, pins]} label="Speed through the corner" draw={(c, s) => {
        drawBrakes(c, s, (row.enter - from) / len, (row.exit - from) / len, brakes)
        drawChart(c, s, lap, ref, f, pins)
      }} />
    </div>
  )
}

/** The driver's own words about a corner, and on their own lap the way to write them. */
function Notes(props: { post: LapPost; isMine: boolean; row: CornerRow; notes: Comment[]; onSaid: (c: Comment) => void; onGone: (id: string) => void }) {
  const { post, row, notes } = props
  const [text, setText, sent] = useDraft(`${post.id} ${row.n}`)
  const [error, say] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [{ id: rewriting }, change] = useState<{ id: string | null }>({ id: null }), rewrite = (id: string | null) => change({ id }), [gone, setGone] = useState<Gone | null>(null)   // drawn also where it was none already: one that stood there from before is done
  const box = useRef<HTMLDivElement>(null), head = useRef<HTMLHeadingElement>(null)
  const key = useRef(requestKey()).current
  const send = async (e: Event) => {
    e.preventDefault()
    if (busy || !text.trim()) return
    setBusy(true)
    say(null)
    try {
      const atM = row.apex * post.trace.lengthM
      props.onSaid(await going(`${post.id} ${row.n}`, api.comment(post.id, text, atM, key.of([post.id, text, atM]))))
      key.forget()
      sent(text)
    } catch (err) {
      say(failed(err))
    }
    setBusy(false)
  }
  /** Puts the focus on a note's own button, once it is drawn. */
  const back = (id: string) => queueMicrotask(() => typing() || box.current?.querySelector<HTMLElement>(`[data-id="${id}"] button`)?.focus())
  const remove = async (c: Comment) => {
    say(null)
    try {
      await api.deleteComment(c.id)
      props.onGone(c.id)
      setGone({ id: c.id, line: 'Note deleted.' })
    } catch (err) {
      say(failed(err))
    }
  }
  const restore = async () => {
    try {
      const c = await api.restoreComment(gone!.id)
      props.onSaid(c)
      setGone(null)
      back(c.id)
    } catch (err) {
      setGone({ id: '', line: failed(err) })
    }
  }
  if (!notes.length && !props.isMine) return null
  return (
    <div class="lrn-notes" ref={box}>
      <h2 ref={head} tabIndex={-1}>{props.isMine ? `Your notes on C${row.n}` : `Try this, says ${post.author.name}`}</h2>
      {notes.map((c) => (
        <div key={c.id} data-id={c.id}>
          {rewriting === c.id || (props.isMine && isChanging(c)) ? <Rewrite c={c} done={(now) => { rewrite(null); if (now) props.onSaid(now); back(c.id) }} />
            : <p><Words {...c} /> <time class="k-meta" title={day(c.createdAt)} dateTime={new Date(c.createdAt).toISOString()}>{ago(c.createdAt)}</time><Edited at={c.editedAt} /></p>}
          {props.isMine && rewriting !== c.id && !isChanging(c) ? (
            <div class="soc-does">
              <button type="button" aria-label="Edit your note" onClick={() => rewrite(c.id)}>Edit</button>
              <button type="button" aria-label="Delete your note" onClick={() => void remove(c)}>Delete</button>
            </div>
          ) : null}
        </div>
      ))}
      {props.isMine ? <Later quiet key={row.n} load={own} with={{ post, row }} /> : null}
      {props.isMine ? (
        <form class="soc-say" onSubmit={send}>
          <MentionInput up label={`A note on C${row.n}, for whoever sees this lap`} placeholder="Add a note for others" max={COMMENT_MAX} value={text} onValue={setText} />
          <button type="submit" class="k-btn" disabled={busy || !text.trim()}>Add note</button>
        </form>
      ) : null}
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      <Undo gone={gone} onUndo={() => void restore()} onEnd={() => setGone(null)} back={head} />
    </div>
  )
}

export default function Learn(props: { id: string; vs: string | null; q: string }) {
  const page = useAsync(async () => {
    const [refs, said, lesson] = await Promise.all([loadRefs(props.id), gistAt(props.id).then((g) => g.items, () => [] as Comment[]), api.lesson(props.id)])
    // With no lap of the reader's to hold it to, somebody's (WEB-178).
    const beside = refs.isMine || mineOf(refs, null) ? null : await bestBeside(refs).catch(() => null)
    return { refs, beside, lesson, notes: said.filter((c) => c.atM !== undefined && c.author.id === refs.post.author.id).sort((a, b) => a.atM! - b.atM!) }
  }, [props.id])
  const latest = useRef<Comment[]>([])
  latest.current = page.data?.notes ?? []
  const d = page.data, refs = d?.refs ?? null, post = refs?.post, mine = refs && mineOf(refs, props.vs), vs = mine ?? (props.vs ? null : d?.beside ?? null)
  const walk = useAsync(async () => {
    if (!refs) return null
    const [a, b, other] = await Promise.all([api.telemetry(refs.post.id), vs ? telemetryOf(vs) : null, vs && !vs.open ? api.post(vs.id).catch(() => undefined) : undefined])
    const w = await askCorners({ lap: a, mine: b, outline: refs.outline })
    return { ...w, a, lap2: w.b?.lap ?? null, beside: vs && w.b ? laidOn(vs, w.b) : null, other, of: vs?.id }
  }, [refs?.post.id, vs?.id], 'still')
  const w = walk.data && walk.data.of === vs?.id ? walk.data : null
  const [byTrack, setByTrack] = useState(false), [more, setMore] = useState(false), [pick, setPick] = useState(false)
  const [n, setN] = useState(() => Number(new URLSearchParams(props.q).get('c')) || 0), [end, setEnd] = useState(false)
  const [tried, setTried] = useState<number[] | null>(null)
  const [error, say] = useState<string | null>(null)
  const clip = useRef<Clip | null>(null), swipe = useRef<[number, number] | null>(null)
  const [near, setNear] = useState(() => matchMedia(PHONE).matches)
  useEffect(() => { const m = matchMedia(PHONE), f = () => setNear(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [])

  const name = post?.author.name ?? '', held = w?.lap2 ? vs : null, me = held ? (!mine ? held.label : refs!.isMine ? 'your other lap' : 'you') : null
  const its = mine || !vs ? 'your lap' : `${vs.label}'s lap`
  const rows = useMemo(() => (w ? stepsOf(w, w.a.lengthM, byTrack || !w.lap2 || !mine) : []), [w, byTrack, !mine])
  const i = Math.max(0, rows.findIndex((r) => r.n === n)), row = rows[i]
  const [at, setAt] = useState(0)
  useEffect(() => { if (row) setAt(row.part[0]) }, [row?.n])
  const scrub = useCallback((f: number) => { setAt(f); clip.current?.seek(f) }, [])

  const turn = useRef((_: number) => {})
  const open = (k: number) => {
    setN(k)
    setEnd(false)
    say(null)
    // The corner is in the address, so that a reload or a copied link opens it; no step of the history for each.
    history.replaceState(history.state, '', `${to.learn(props.id, props.vs)}?c=${k}`)
  }
  turn.current = (by) => {
    if (end) { if (by < 0) setEnd(false); return }
    const r = rows[i + by]
    if (r) open(r.n)
    else if (by > 0 && rows.length) { if (clip.current?.playing) clip.current.toggle(); setEnd(true) }
  }
  useEffect(() => {
    // On its way up, as Home's R: on its way down a key is the analysis app's, and stopped (nav.ts).
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).matches?.('input, select, textarea, [role=slider], [role=radio]') || document.querySelector('dialog[open]')) return
      const by = { ArrowRight: 1, n: 1, ArrowLeft: -1, p: -1 }[e.key]
      if (by) turn.current(by)
    }
    addEventListener('keyup', key)
    return () => removeEventListener('keyup', key)
  }, [])
  const down = (e: PointerEvent) => { swipe.current = e.pointerType !== 'mouse' && e.isPrimary && e.clientX > EDGE && e.clientX < innerWidth - EDGE && !(e.target as Element).closest('.lrn-chart, input, .k-seg') ? [e.clientX, e.clientY] : null }
  const up = (e: PointerEvent) => {
    if (!swipe.current || !e.isPrimary) return
    const x = e.clientX - swipe.current[0], y = Math.abs(e.clientY - swipe.current[1])
    swipe.current = null
    if (Math.abs(x) > SWIPE && Math.abs(x) > 2 * y) turn.current(x < 0 ? 1 : -1)
  }
  useEffect(() => { if (post) document.title = `${refs!.isMine ? 'Notes on' : 'Learn'} ${lapTime(post.lapTimeS)} at ${post.track.name} — Pacer` }, [post?.id])

  if (page.error) return <Failed line={page.error} retry={page.code === 'not-found' ? undefined : page.retry} />
  if (walk.error) return <Failed line={walk.error} retry={walk.retry} />
  if (!d || !refs || !post || !w) return <div class="lrn" aria-busy="true" aria-label="Loading the lap"><Skeleton h={44} /><Skeleton class="lrn-wait" /><Skeleton h={120} /></div>

  const marked = tried ?? d.lesson.tried, isTried = !!row && marked.includes(row.n)
  const mark = () => {
    const was = marked, on = !isTried
    say(null)
    setTried(on ? [...was, row!.n] : was.filter((k) => k !== row!.n))   // shown at the click; put back if it fails
    api.tryCorner(post.id, row!.n, rows.length, on).then((l) => setTried(l.tried), (e) => { setTried(was); say(failed(e)) })
  }
  // From the notes as they are when an answer comes (WEB-132): another may have come while it was on its way.
  const noted = (id: string, now: Comment[]) => {
    latest.current = [...latest.current.filter((k) => k.id !== id), ...now].sort((a, b) => a.atM! - b.atM!)
    page.set((was) => ({ ...was, notes: latest.current }))
    void api.post(post.id).then((p) => patchFeed(p.id, { commentCount: p.commentCount }), () => {})
  }
  const here = d.notes.filter((c) => cornerAt(w.corners, c.atM! / w.a.lengthM, w.a.lengthM)?.n === row?.n), places = here.map((k) => k.atM! / w.a.lengthM)
  const lines = [
    w.mineTurned ? `${its[0]!.toUpperCase()}${its.slice(1)} goes round the other way, so the two are not compared.` : '',
    w.lapTurned ? "This lap goes round the other way than the track's outline: its corners are numbered along the lap itself." : '',
    props.vs && !mine ? 'The lap to compare with is not one of yours here, so this is one lap alone.' : '',
    held && !held.post && !refs.open.sure ? "Whether the open recording is from this track hasn't been checked." : '',
    refs.isMine || mine || props.vs || !held ? '' : `You have no lap here yet: beside ${held.label}'s ${lapTime(held.lapTimeS)}.`,
  ].filter(Boolean)
  const whose = refs.isMine ? 'this lap' : `${name}'s lap`, blind = row && (row.blind[0] || row.blind[1])
  const timeS = row ? Math.round((atFraction(w.a.t, row.exit) - atFraction(w.a.t, row.enter)) * 1000) / 1000 : 0
  const own = [...refs.mine, ...refs.open.laps], other = !held ? null : !mine ? held.label : refs.isMine ? 'Other lap' : 'You'
  const target = row && !blind && me === 'you' && !here.length ? aim(row, name) : null
  const quicker = row && held && !blind && Math.abs(row.dMs) >= row.levelMs ? (row.dMs < 0 ? 'lose' : 'gain') : ''
  return (
    <article class="lrn" onPointerDown={down} onPointerUp={up} onPointerCancel={() => (swipe.current = null)}>
      <header class="lrn-head">
        <a class="k-icon-btn" href={to.lap(post.id)} aria-label="Back to the lap"><Icon name="x" /></a>
        <h1 tabIndex={-1}>{refs.isMine ? 'Notes on your' : `Learn ${name}'s`} {lapTime(post.lapTimeS)}</h1>
        {own.length ? <button type="button" class="k-chip" aria-haspopup="dialog" onClick={() => setPick(true)}>{held ? `Beside ${lapTime(held.lapTimeS)}` : 'Compare'}<Icon name="caret-down" size={14} /></button> : null}
      </header>
      {rows.length ? (
        <nav class="lrn-dots" aria-label="Corners">
          {rows.map((r, k) => <button key={r.n} type="button" class={`${k < i || end ? 'past' : ''} ${marked.includes(r.n) ? 'done' : ''}`} aria-current={r === row && !end ? 'step' : undefined} aria-label={`C${r.n}${marked.includes(r.n) ? ', tried' : ''}`} onClick={() => open(r.n)}><i /><span>C{r.n}{marked.includes(r.n) ? ' ✓' : ''}</span></button>)}
        </nav>
      ) : null}
      {lines.map((l) => <p key={l} class="k-meta">{l}</p>)}
      {!row ? <p class="k-body">No corner stands out on this lap's line, so there is nothing to go through.</p> : end ? (
        <section class="lrn-end" aria-label="The end of the walk">
          <span class="lrn-ring" style={{ '--p': `${(marked.length / rows.length) * 100}%` }}><b>{refs.isMine ? d.notes.length : marked.length}</b><span>{refs.isMine ? (d.notes.length === 1 ? 'note' : 'notes') : `of ${rows.length} tried`}</span></span>
          <h2>{refs.isMine ? 'That is every corner' : marked.length === rows.length ? 'You tried them all' : 'That is the lap'}</h2>
          {held && mine && !refs.isMine ? <p class="k-body">{lapTime(held.lapTimeS)} against {lapTime(post.lapTimeS)}: {Math.abs(held.lapTimeS - post.lapTimeS).toFixed(3)} s {isLevel(held.lapTimeS - post.lapTimeS, lapLevel(held, post)) ? 'apart, too close for GPS to be sure' : held.lapTimeS > post.lapTimeS ? 'to find' : 'ahead'}.</p> : null}
          <div class="lrn-does">
            {refs.isMine ? null : <CompareButton post={post} label={mine?.post ? undefined : 'Compare'} own={mine?.post?.id} look="primary" class="big wide" />}
            {!refs.isMine && (post.goal || !mine || mine.lapTimeS > post.lapTimeS) ? <GoalButton post={post} level={!!held && isLevel(held.lapTimeS - post.lapTimeS, lapLevel(held, post))} /> : null}
            <button type="button" class="k-btn" onClick={() => open(rows[0]!.n)}>Go through it again</button>
            <a class="k-btn" href={to.lap(post.id)}>Back to the lap</a>
          </div>
        </section>
      ) : (
        <>
          <div class="lrn-screen">
            <Round post={post} other={w.other} w={w} row={row} names={[refs.isMine ? 'This lap' : name, other ?? '']} notes={places} at={at} onAt={setAt} clip={clip} near={near} />
            <div class="lrn-words">
              <p class="lrn-c-name"><b>C{row.n}</b> {row.left ? 'Left' : 'Right'} · {i + 1} of {rows.length}</p>
              <p class={`lrn-lead ${quicker}`} role="status">{blind ? `The GPS dropped out here on ${row.blind[0] ? whose : its}${row.blind[0] && row.blind[1] ? ` and on ${mine ? 'yours' : its}` : ''}, so there are no figures.` : leadOf(row, timeS, me)}</p>
              {blind ? null : <Three row={row} other={other} />}
              {target ? <div class="lrn-try"><h2>Try this</h2><p>{target}</p></div> : null}
              <Notes key={row.n} post={post} isMine={refs.isMine} row={row} notes={here} onSaid={(c) => noted(c.id, [c])} onGone={(id) => noted(id, [])} />
              {error ? <p class="soc-err" role="alert">{error}</p> : null}
              <button type="button" class="lrn-more" aria-expanded={more} onClick={() => setMore(!more)}>Details<Icon name={more ? 'caret-up' : 'caret-down'} size={16} /></button>
            </div>
          </div>
          {more ? (
            <section class="lrn-detail" aria-label="Details">
              {held && mine ? <Segmented label="Order of the corners" options={[{ value: 'loss', label: 'Biggest loss first' }, { value: 'track', label: 'Track order' }] as const} value={byTrack ? 'track' : 'loss'} onChange={(v) => { open(row.n); setByTrack(v === 'track') }} /> : null}
              {post.media?.video ? <div class="lrn-map"><Canvas class="lrn-c" deps={[w, row, at, here.length]} label={`C${row.n}: ${held ? 'both lines' : 'the line'} through it`} draw={(c, s) => drawStretch(c, s, { a: w.a, b: w.lap2, offset: w.offset, part: row.part, row, at, notes: places })} /></div> : null}
              <Speeds a={w.a} b={w.lap2} part={row.part} row={row} notes={places} at={at} onAt={scrub} clip={() => clip.current} film />
              {blind ? null : <dl class="lrn-facts">{factsOf(row, timeS, me).map((f) => <div key={f.what}><dt>{f.what}</dt><dd>{f.text}</dd></div>)}</dl>}
              {held ? <p class="k-meta">Both lines are true to a few metres: do not read their gap as one.</p> : null}
            </section>
          ) : null}
          <div class="lrn-bar">
            <button type="button" class="k-icon-btn" aria-label="Previous corner" disabled={i === 0} onClick={() => turn.current(-1)}><Icon name="caret-left" /></button>
            {refs.isMine ? <span /> : <button type="button" class={`k-btn big lrn-tried ${isTried ? 'on' : ''}`} aria-pressed={isTried} onClick={mark}>{isTried ? <Icon name="check" size={20} /> : null}{isTried ? 'Tried' : 'Tried it'}</button>}
            <button type="button" class="k-btn big primary" onClick={() => turn.current(1)}>{i === rows.length - 1 ? 'Finish' : 'Next corner'}</button>
          </div>
        </>
      )}
      <Sheet open={pick} title="Compared with" onClose={() => setPick(false)}>
        {own.map((l) => <SheetRow key={l.id} icon={<Icon name={l.open ? 'folder-open' : 'clock'} size={20} />} title={lapTime(l.lapTimeS)} line={l.open ? `${l.label}, open recording` : l.label} on={mine?.id === l.id} onClick={() => { setPick(false); location.hash = to.learn(post.id, l.id) + (row ? `?c=${row.n}` : '') }} />)}
      </Sheet>
      {w.b && row ? null : <span class="soc-sr">{plural(rows.length, 'corner')}</span>}
    </article>
  )
}
