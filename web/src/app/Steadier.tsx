// SRV-35: the switch of the steadier times, at the foot of the laps of a recording whose GPS wanders (analysis/wander.ts), and there alone: on clean GPS they
// are no better than the measured ones. Off until it is asked for, and kept with the recording. On, the page shows a view of the Session (analysis/steadyLaps.ts)
// and leaves out all that goes by the measured times. The passes come from the sectors worker, once the page is idle.
// SRV-48: beside it, on any recording with its film at hand, the lap times off the film (video/film.ts), an experiment that only the driver starts. One of the two
// is on, or none. What is under way belongs to the recording and not to this part of the page: it goes on while other pages are looked at, and after a reload.
import { useEffect, useState } from 'preact/hooks'
import { driftedOf } from '../analysis/drifted'
import { type FilmTimes, filmedOf, filmOf, offBy, passesOf } from '../analysis/filmLaps'
import { covers } from '../analysis/beside'
import { interpAt } from '../analysis/lag'
import { FILM_S, quickerFound, steadyLaps, type SteadyLaps } from '../analysis/steadyLaps'
import { wanderLevel } from '../analysis/wander'
import type { Session } from '../contracts'
import { filmId, halfOf, keepHalf, saveFilm, saveSteadier, storedFilm, storedSteadier } from '../store/sessions'
import type { Begun, Way } from '../video/film'
import { toast } from '../kit/toast'
import { settle, unsettled } from './steadyNow'
import { secs } from './asGood'
import { about, lapTime } from './format'
import { MoreTools } from './Head'
import { store, useStore } from './store'

/** The last ones made: on, off and on again is the same view. */
const made = new WeakMap<object, SteadyLaps | null>()
const viewOf = (s: Session, by: 'film' | 'steady' = 'steady'): SteadyLaps | null => {
  const of = s[by]
  if (!of) return null
  if (!made.has(of)) made.set(of, by === 'film' ? steadyLaps(s, s.film) : steadyLaps(s))
  return made.get(of)!
}
const playing = (): boolean => [...document.querySelectorAll('video')].some((v) => !v.paused && !v.ended)
/** Shows the laps as they were asked for. */
function show(s: Session): void {
  const st = store.get(), view = (s.film?.on ? viewOf(s, 'film') : s.steadier && wanderLevel(s) > 0 ? viewOf(s) : null)?.view ?? null, to = view ?? s
  if (st.session !== s || (st.view ?? null) === view) return
  // SRV-56: the best is on the page until another lap is picked: by the other times that may be another lap, and the head names it.
  const best = st.selectedLapN === (st.view ?? s).summary.fastestN && !playing(), n = !best && to.laps.some((l) => l.n === st.selectedLapN && l.valid) ? st.selectedLapN : to.summary.fastestN
  store.set({ view, selectedLapN: n, refLapN: null, cross: false, at: null, lapOrder: undefined })
}
/** Whether it is kept. */
const save = async (s: Session): Promise<boolean> => { const { demo, files } = store.get(); return demo || saveSteadier(s, files).then(() => s.film && saveFilm(s, files)).then(() => true, (e) => { console.warn('[steadier] not saved:', e); return false }) }
/** One is on, or none. */
function pick(s: Session, by: 'film' | 'steady' | null): Promise<boolean> {
  s.steadier = by === 'steady'
  if (s.film) s.film.on = by === 'film'
  show(s)
  return save(s)
}

/** Share and Compare: by the measured times, whatever is on the page. */
export function measured(): void { const s = store.get().session; if (s && store.get().view) { void pick(s, null); toast('By the measured times') } }

// ---- the film being read
interface Now { s: Session; id: string; way: Way | null; half: Begun | null; stop: (() => void) | null; failed?: string }
let now: Now | null = null
const heard = new Set<() => void>()
const say = (patch?: Partial<Now>): void => { if (now && patch) now = { ...now, ...patch }; for (const fn of heard) fn() }
/** Another recording, or another start line: this one goes on when it is opened again. */
const gone = (n: Now): boolean => { const st = store.get(); return st.session !== n.s || filmId(n.s, st.files) !== n.id }
store.subscribe(() => { if (now?.stop && gone(now)) { now.stop(); now = null; say() } })

async function start(s: Session, half: Begun | null): Promise<void> {
  const { files } = store.get(), id = filmId(s, files), mine = (): boolean => now?.id === id && now.s === s
  now?.stop?.()
  now = { s, id, way: { share: 0, leftS: NaN, waits: false }, half, stop: () => {} }
  say()
  try {
    await keepHalf<Begun>(id, { of: id, refs: half?.refs ?? [], curves: half?.curves ?? [] })     // from now on a reload goes on
    const [{ film }, steady] = await Promise.all([import('../video/film'), unsettled(s) ? settle(s).then((ok) => (ok ? s.steady : undefined)) : s.steady !== undefined ? s.steady : import('./Sectors').then((m) => m.steadied(s))])
    if (!mine() || !now!.stop) return
    if (steady === undefined || gone(now!)) { now = null; return say() }
    const passes = passesOf(s, steady), all = passes.t.map((t) => interpAt(t, s.t, s.mediaT, { j: 0 })), has = filmedOf(s, all), some = <T,>(a: T[]): T[] => has.map((i) => a[i]!)
    const job = film(s, files, { t: some(passes.t), stint: some(passes.stint), sigma: some(passes.sigma) }, id, half, (way) => { if (mine() && now!.stop) say({ way }) }, async (b) => { if (mine()) { now!.half = b; if (now!.stop) await keepHalf(id, b) } }, store.get().video?.[0]?.width)
    say({ stop: job.stop })
    const { at, sure } = await job.done, off = offBy(s, at, sure), beside = off === null ? null : await import('./filmBeside')
    if (!mine() || gone(now!)) return
    now = null
    has.forEach((i, k) => (all[i] = at[k]!))
    // The film moves under the laps, not the laps: its crossings stay where they are on the log's clock, which is where the log has the line.
    if (beside) beside.shift(s, off!)
    s.film = { ...passes, of: filmOf(s), at: all, sure: all.map((_, i) => !!sure[has.indexOf(i)]) } satisfies FilmTimes
    if (beside) { beside.shifted(s); if (Math.abs(off!) > 0.02) toast(`The video was off the laps by ${Math.abs(off!).toFixed(2)} s, and is lined up now`, { ms: 8000 }) }
    const kept = pick(s, viewOf(s, 'film')?.filmed ? 'film' : s.steadier ? 'steady' : null)
    say()
    if (await kept) await keepHalf(id, null)      // in this order: a page closed in between has the one or the other. Not kept, for want of room: the half stays, and goes on from there
  } catch (e) {
    if (!mine() || !now!.stop) return   // stopped
    if (e instanceof Error && e.name === 'TooMuch') {
      await keepHalf(id, null)
      const { minutes } = e as import('../video/film').TooMuch
      return say({ stop: null, way: null, half: null, failed: minutes ? `This device is too slow for this film: it would take about ${minutes} min. Nothing was started.` : 'This device can’t read a film this large. Nothing was started; a computer can.' })
    }
    console.warn('[film]', e)
    say({ stop: null, way: null, failed: "The film couldn't be read to the end." })
  }
}
function stop(): void {
  const n = now
  if (!n?.stop) return
  const by = n.stop
  now = { ...n, stop: null, way: null, half: { ...(n.half ?? { of: n.id, refs: [], curves: [] }), stopped: true } }
  by(); void keepHalf(n.id, now.half); say()
}

/** By the codec's name alone: no worker for a question. */
const CODEC: Record<string, string> = { hvc1: 'hvc1.1.6.L153.B0', hev1: 'hev1.1.6.L153.B0', avc1: 'avc1.640033' }
const readable = async (codec = 'avc1'): Promise<boolean> => typeof VideoDecoder !== 'undefined' && !!(await VideoDecoder.isConfigSupported({ codec: CODEC[codec] ?? codec }).catch(() => null))?.supported
const minutes = (leftS: number): string => (leftS < 45 ? 'under a minute left' : `about ${Math.max(1, Math.round(leftS / 60))} min left`)

function Film({ session: s }: { session: Session }) {
  const files = useStore((x) => x.files), codec = useStore((x) => x.video?.[0]?.codec), demo = useStore((x) => !!x.demo), [, again] = useState(0), [can, setCan] = useState<boolean | null>(null)
  const there = !demo && !!files.length && (!s.raw.logger || !!s.raw.logger.film) && !s.videoOnly, id = there ? filmId(s, files) : ''
  useEffect(() => { const on = () => again((n) => n + 1); heard.add(on); return () => void heard.delete(on) }, [])
  useEffect(() => {
    if (s.film && s.film.of !== filmOf(s)) { delete s.film; show(s) }
    if (!there) return
    let live = true
    void (async () => {
      if (!s.film) { const was = await storedFilm(s, files); s.film ??= was }
      const ok = await readable(codec), half = s.film || !ok || now?.id === id ? null : await halfOf<Begun>(id)
      if (!live) return
      if (s.film?.on) show(s)
      if (half?.stopped) { now = { s, id, way: null, half, stop: null }; say() } else if (half) void start(s, half)
      setCan(ok)
    })()
    return () => { live = false }
  }, [s, id, codec])

  const f = s.film?.of === filmOf(s) ? s.film : undefined, is = f ? viewOf(s, 'film') : null, passes = s.laps.filter((l) => l.valid && covers(s, l)).length
  if (f && is) {
    const n = is.view.laps.length, rest = n - is.filmed, quick = quickerFound(is)
    if (!is.filmed) return <div class="steadier"><p>The film can’t tell when the laps began: at the start line its picture differs too much from lap to lap. The times stay as they were.</p></div>
    return (
      <div class="steadier">
        <button type="button" class="switch" role="switch" aria-checked={!!f.on} aria-describedby="film-why" onClick={() => pick(s, f.on ? null : 'film')}><span>Times from the film <small>Experiment</small></span><i /></button>
        <p id="film-why">{f.on
          ? <>{is.filmed} of {n} laps timed from the film, good to about {FILM_S} s{rest ? <>; the {rest} marked GPS {rest > 1 ? 'are' : 'is'} not, as the film was not sure</> : null}{quick ? `. Lap ${quick.label ?? quick.n}, about ${about(lapTime(quick.timeS), quick.dp)}, may be your quickest` : ''}. Sectors, corners and gaps go by the measured times: switch this off for them. So do Share and Compare, which switch it off themselves.</>
          : <>Read off the picture at the start line, for {is.filmed} of {n} laps.</>}</p>
      </div>
    )
  }
  if (!there || passes < 4 || can === null) return null
  if (!can) return <div class="steadier" data-few=""><p>This browser can’t read this film’s video{/^h[ve]/.test(codec ?? '') ? ' (HEVC)' : ''}, so the laps can’t be timed from it.</p></div>
  const on = now?.id === id ? now : null
  if (on?.stop) {
    const { share, leftS, waits } = on.way!
    return (
      <div class="steadier">
        <div class="film-go"><b>Timing the laps from the film</b><button type="button" class="act small" onClick={stop}>Stop</button></div>
        <progress max={1} value={share} aria-label="Timing the laps from the film" />
        <p>{waits ? 'Waiting while the video plays.' : `${Math.floor(100 * share)} %${Number.isFinite(leftS) ? `, ${minutes(leftS)}` : ''}. You can go on using Pacer.`}</p>
      </div>
    )
  }
  return (
    <div class="steadier" data-few={on ? undefined : ''}>
      <div class="film-go"><b>Time the laps from the film <small>Experiment</small></b><button type="button" class="act small" onClick={() => void start(s, on?.half ? { ...on.half, stopped: false } : null)}>{on?.half ? 'Go on' : 'Start'}</button></div>
      <p>{on?.failed ? `${on.failed} ` : on?.half ? 'Stopped. ' : ''}Closer than GPS where the picture at the start line can be matched from lap to lap. Takes about {Math.max(1, Math.ceil(passes / 45))} min, on this device alone.</p>
    </div>
  )
}

export function Steadier({ session }: { session: Session }) {
  return <><Drift session={session} /><Film session={session} /><Official session={session} /><MoreTools class="lap-trust tools" /></>
}
/** SRV-66: each way of timing held against a results sheet. */
function Official({ session: s }: { session: Session }) {
  const demo = useStore((x) => !!x.demo)
  if (demo || s.videoOnly || s.laps.filter((l) => l.valid).length < 7) return null
  return <button type="button" class="lap-trust" data-few="" onClick={() => void import('./Official').then((m) => m.openOfficial(s)).catch((e) => { console.error(e); store.set({ error: "A part of this page didn't load — reload it." }) })}>Check against official times</button>
}
function Drift({ session: s }: { session: Session }) {
  const late = useStore((x) => x.late), by = useStore((x) => x.view), on = !!by && !s.film?.on, [, again] = useState(0), poor = wanderLevel(s) > 0
  useEffect(() => {
    if (!poor || !s.stats?.trust) return   // the late message puts figures on the laps: not before
    let live = true
    const ready = async (): Promise<void> => {
      if (s.steadier === undefined && !store.get().demo) s.steadier = (await storedSteadier(s, store.get().files)) || undefined
      if (unsettled(s) && (!(await settle(s)) || store.get().session !== s)) return
      if (!live) return
      if (s.steady && !s.drifted && s.laps.some((l) => l.excludedBy === 'off-line')) { s.drifted = driftedOf(s); if (s.drifted.length) store.set({ late: (store.get().late ?? 0) + 1 }) }
      if (s.steadier) show(s)
      again((n) => n + 1)
    }
    const at = (window.requestIdleCallback ?? setTimeout)(() => void ready().catch((e) => console.warn('[steadier]', e)), { timeout: 4000 } as IdleRequestOptions & number)
    return () => { live = false; (window.cancelIdleCallback ?? clearTimeout)(at) }
  }, [s, s.laps, late === undefined, poor])

  const is = poor ? viewOf(s) : null
  if (!is) return null
  const { found } = is, quick = quickerFound(is)
  return (
    <div class="steadier">
      <button type="button" class="switch" role="switch" aria-checked={on} aria-describedby="steadier-why" onClick={() => pick(s, on ? null : 'steady')}><span>Steadier times</span><i /></button>
      <p id="steadier-why">{on
        ? <>Estimated without the drift of GPS, good to about {is.withinS.toFixed(is.view.estimate)} s{found.size ? `; ${found.size} ${found.size > 1 ? 'laps' : 'lap'} GPS had missed ${found.size > 1 ? 'are' : 'is'} found, less surely` : ''}{quick ? `. Lap ${quick.label ?? quick.n}, about ${about(lapTime(quick.timeS), is.view.estimate)}, may be your quickest` : ''}. Sectors, corners and gaps go by the measured times: switch this off for them. So do Share and Compare, which switch it off themselves.</>
        : <>GPS drifted here and cannot tell laps under {secs(wanderLevel(s))} s apart. This estimates the times without the drift{found.size ? ` and finds ${found.size} ${found.size > 1 ? 'laps' : 'lap'} it missed` : ''}.</>}</p>
    </div>
  )
}
