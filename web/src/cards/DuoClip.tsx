// "Save a clip" of a comparison (WEB-238): two laps locked to the same place on the track, through the corner where most time changes hands
// or any other stretch, as an MP4 to post somewhere. The preview plays with the comparison's own engine (compare/elementEngine.ts) and is
// painted by the function the export worker paints with (export/duo.ts). The person saves the file; nothing is sent.

import { ofName } from '../compare/names'
import { slotLevel } from '../compare/level'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { HUE, U, gap } from '../app/format'
import { askCompare } from '../compare/ask'
import { ElementEngine } from '../compare/elementEngine'
import { namesOf } from '../compare/names'
import { isPlain, keptAlign } from '../compare/pictureAlign'
import type { Told } from '../compare/gapTold'
import { mostIn, stretchLevel, stretchName } from '../compare/say'
import { stretchSays } from '../compare/walk'
import { noBrakeSays } from '../compare/say'
import { stopsOf } from '../compare/stops'
import type { Slot } from '../compare/store'
import { fits, outlineFor, sampleLap, slotOf, telemetryFor } from '../compare/storeLaps'
import { type CompareAnswer, type CompareClip, type Span, partLevel } from '../compare/types'
import { type DuoHold, type Pair, DUO_SLOW, duoBytes, duoFps, duoGap, duoSeconds, holdsIn, paintDuo, slowAt } from '../export/duo'
import type { DuoJob, ExportProgress } from '../export/protocol'
import { canExport, runExport, type RunHandle } from '../export/run'
import type { Picture } from '../export/vertical'
import { setExporting } from '../exporting'
import { Chip, Segmented } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { reducedMotion } from '../kit/theme'
import { FPS } from '../social/clipSync'
import { atFraction, fractionAt, warped } from '../social/maths'
import { type Film as Playing, SeamFilm } from '../video/seam'
import { type DuoFilm, filmOf } from './duoFilm'
import { DUO_SHAPES, type DuoLayout, type DuoShape, type DuoWho, facesOf, layDuo } from './duoStill'
import { ShareButton, Shows, mb, openSheet, why } from './dialog'
import type { Film } from './reel'
import { Strip } from './Strip'
import type { Freezes } from './DuoHolds'
import './duoClip.css'

const MP4 = 'video/mp4', SCALE = 0.5
/** A corner is shown from this long before it to this long after it, s. */
const LEAD_S = 1.5

export interface DuoOf { /** The reference, and the lap held against it. */ slots: Pair<Slot>; answer: CompareAnswer; /** Which laps of the answer they are. */ at: Pair<number>; /** Chosen where it was opened from. */ part?: number | null; /** The second is a film lined up by hand (compare/plainClip.ts): the whole lap, and of it the time alone. */ hand?: HandOf }
export interface HandOf { film: DuoFilm; turn: number; name: string; /** Whom it is for; '': nobody by name. */ to: string; took: string; told: Told; says: string; /** Its seconds with both started together at the line, by the films' own clocks: one falls behind as they did (SRV-104.44). `film.t` has them at one place. */ race: number[] }
type State = { is: 'ready' } | { is: 'making'; p: ExportProgress | null } | { is: 'saved'; line: string; name: string; file: () => Promise<Blob> } | { is: 'failed'; line: string }
type Films = Pair<DuoFilm | null>

const LAYOUTS: [DuoLayout, string][] = [['split', 'Side'], ['stack', 'Stack'], ['wipe', 'Wipe'], ['ghost', 'Ghost'], ['pip', 'PiP']]   // named as the studio's views are
const slug = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'lap'

function Maker(props: { /** Of a film lined up by hand: how the two go, and the other way. */ race?: boolean; setRace?: (on: boolean) => void; of: DuoOf; films: Films; faces: Pair<HTMLImageElement>; who: Pair<DuoWho> }) {
  const { of: { answer, slots, at: [ra, rb], hand: eye }, films, faces, who } = props, ref = answer.laps[ra]!, lap = answer.laps[rb]!, { t } = ref.lap
  const at = useMemo(() => films.map((f, i) => f && warped(i && eye && props.race ? eye.race : f.t, (i ? lap : ref).warp)) as Pair<number[] | null>, [])
  const most = useMemo(() => eye ? null : props.of.part ?? mostIn(answer, rb, ra), []), filmed = at.filter(Boolean).length
  const spanOf = (p: number): Span => {
    const { from, to } = answer.parts[p]!, c = answer.corners.find((x) => x.part === p), m = ref.lap.lengthM
    const brake = c ? Math.min(c.enter, ...[ra, rb].flatMap((i) => { const b = c.laps[i]!.brakeM; return b === null ? [] : [c.apex - b / m] })) : from
    return [fractionAt(t, Math.max(0, atFraction(t, Math.max(0, Math.min(from, brake))) - LEAD_S)), fractionAt(t, atFraction(t, to) + LEAD_S)]
  }
  const [part, pick] = useState<number | null>(most), [span, setSpan] = useState<Span>(() => (most === null ? [0, 1] : spanOf(most)))
  const [shape, setShape] = useState<DuoShape>('9:16'), [layout, setLayout] = useState<DuoLayout>('stack'), [map, setMap] = useState(true), [slow, setSlow] = useState(false), [crops, setCrops] = useState<Pair<number>>([0.5, 0.5])
  const [playing, setPlaying] = useState(false), [ended, setEnded] = useState(false), [state, set] = useState<State>({ is: 'ready' }), [f, showPlace] = useState(span[0])
  const making = state.is === 'making', whole = span[0] <= 0 && span[1] >= 1
  const canvas = useRef<HTMLCanvasElement>(null), stage = useRef<HTMLDivElement>(null), els = useRef<HTMLVideoElement[][]>([[], []]).current, reels = useRef<Pair<Playing | null>>([null, null])
  const engine = useRef<ElementEngine | null>(null), job = useRef<RunHandle | null>(null), main = useRef<HTMLButtonElement>(null)

  // Slow through the corner that is chosen; of a longer stretch, through the one that matters most in it.
  const slowPart = eye ? null : part ?? (() => { const p = mostIn(answer, rb, ra), c = p === null ? null : answer.parts[p]!; return c && c.from >= span[0] && c.to <= span[1] ? p : null })()
  const slowSpan = useMemo((): Span | null => (slowPart === null ? null : [answer.parts[slowPart]!.from, answer.parts[slowPart]!.to]), [slowPart])
  // Both stopped at the corner's brake point, apex and exit (WEB-271).
  const [Holds, setHolds] = useState<typeof import('./DuoHolds') | null>(null), [frozen, freeze] = useState<Freezes>({ s: 2, at: {} }), [at60, set60] = useState(true), can60 = films.every((v) => (v?.fps ?? 0) > 45)
  const corner = useMemo(() => answer.corners.find((c) => c.part === slowPart), [slowPart]), stops = useMemo(() => (corner ? stopsOf(corner, [ra, rb], ref.lap.lengthM, undefined, (i) => noBrakeSays(answer, corner, i)) : []), [corner])
  const about = useMemo(() => {
    const [a, b] = [slots[0].post, slots[1].post]
    if (slots.some((x) => x.local)) return ''
    const two = (p: string, q: string) => (p === q ? p : `${p} v ${q}`)
    // Of one driver the laps are called by number or day: whose they are is said here.
    return `${a.author.id === b.author.id ? `${a.author.name} · ` : ''}${two(a.vehicleClass, b.vehicleClass)} · ${two(a.conditions, b.conditions)}`
  }, [])
  const where = useMemo(() => {
    if (span[1] >= 1) return 'at the line'
    const on = answer.corners.find((c) => span[1] >= c.enter && span[1] < c.exit), last = answer.corners.filter((c) => c.exit <= span[1]).pop()
    return on ? `in C${on.n}` : last ? `after C${last.n}` : answer.corners[0] ? `before C${answer.corners[0].n}` : ''
  }, [span])
  // As the two were lined up in the player.
  const align = useMemo(() => { const [a, b] = films; if (!a || !b) return undefined; const l = keptAlign(slots[0].key, slots[1].key, a.width / a.height, Math.abs(a.width / a.height - b.width / b.height) < 0.01); return isPlain(l) ? undefined : l }, [])
  /** The part's own gap; of the whole lap, or where there was no GPS, none: the gap where the clip ends is said. */
  const own = useMemo((): Told | undefined => {
    if (whole || [ra, rb].some((i) => answer.spans[i]!.holes.some((h) => h[0] < span[1] && h[1] > span[0]))) return undefined
    const p = part === null ? null : answer.parts[part]!, took = (x: typeof t) => atFraction(x, span[1]) - atFraction(x, span[0]), d = p ? (p.ms[rb]! - p.ms[ra]!) / 1000 : took(lap.lap.t) - took(t)
    const is = Math.abs(d * 1000) < (p ? partLevel(p, ra, rb) : stretchLevel(answer, span, rb, ra)) ? 'level' : d < 0 ? 'ahead' : 'behind'
    return { d, is, text: gap(d), first: is === 'level' ? null : is === 'ahead' ? 1 : 0 }
  }, [span, part])
  const laid = useMemo(() => layDuo({
    ...(eye ? { hand: true } : {}), align, answer, slots: [ra, rb], who, faces, at, shape, layout, map, crops, span, slow: slow ? slowSpan : null, level: slotLevel(answer, ra, rb),
    words: { track: slots.find((x) => !x.local)?.post.track.name || slots[0].post.track.name, about, stretch: part === null ? stretchName(answer, span) : answer.parts[part]!.name, where, says: eye ? [eye.says, 'No GPS in the second film: lined up by eye.'] : stretchSays(answer, span, part, { names: who.map((w) => w.name).reduce<string[]>((all, n, i) => { all[[ra, rb][i]!] = n; return all }, []), focus: rb, ref: ra }) },
  }), [shape, layout, map, crops, span, part, slow])
  const made = useMemo(() => {
    const holds = stops.flatMap((s): DuoHold[] => { const drawn = frozen.at[s.name]; return drawn ? [{ at: s.at, s: frozen.s, name: `C${corner!.n} · ${s.name}`, says: [...s.says], drawn }] : [] })
    const named = part === null ? '' : answer.parts[part]!.name, last = eye ? { ...laid.duo.last, told: eye.told, where: 'over the lap, by hand' } : own ? { ...laid.duo.last, told: own, where: !named ? 'here' : `${/^C\d+$/.test(named) ? 'in' : 'on'} ${named}` } : laid.duo.last
    return { ...laid, duo: { ...laid.duo, holds, last, ...(eye ? { hand: { turn: eye.turn } } : {}) } }
  }, [laid, frozen, stops])

  const now = useRef({ made, f: span[0], ended: false, span, drawn: null as typeof made | null, hold: null as DuoHold | null, past: null as number | null, timer: undefined as ReturnType<typeof setTimeout> | undefined }).current
  now.made = made
  now.span = span
  const paint = () => {
    const c = canvas.current?.getContext('2d', { alpha: false })
    if (!c) return
    const pic = (i: 0 | 1): Picture | null => { const p = reels.current[i], v = p instanceof SeamFilm ? p.shown : (p as HTMLVideoElement | null); return v && v.readyState >= 2 ? { src: v, w: v.videoWidth, h: v.videoHeight } : null }
    const both: Pair<Picture | null> = [pic(0), pic(1)]
    // A 4K film takes a moment to get to its place: until it is there the last picture stays, not half of one (WEB-262).
    if (now.drawn === now.made && films.some((v, i) => v && !both[i])) return
    now.drawn = now.made
    c.setTransform(SCALE, 0, 0, SCALE, 0, 0)
    paintDuo(c, now.made.duo, now.made.still, now.made.end, both, now.f, now.ended ? 1 : 0, now.hold)
  }
  useEffect(() => { if (now.hold) now.hold = made.duo.holds.find((h) => h.name === now.hold!.name) ?? null; paint() }, [made, ended])
  const stand = (h: DuoHold) => {
    const e = engine.current!
    now.hold = h
    now.past = h.at
    now.timer = setTimeout(() => { now.timer = undefined; now.hold = null; e.toggle() }, h.s * 1000)
    e.toggle()
    e.seek(h.at)
  }
  const letGo = () => { clearTimeout(now.timer); now.timer = undefined }
  const rate = () => { const e = engine.current, r = slowAt(now.made.duo, now.f) ? DUO_SLOW : 1; if (e && e.rate !== r) e.rate = r }
  useEffect(() => {
    const clip = (i: 0 | 1): CompareClip | null => { const v = films[i]; return v && { id: slots[i].key, name: who[i].name, url: v.pieces[0]!.url, width: v.width, height: v.height, fps: v.fps ?? FPS, t: at[i]! } }
    // A lap that runs over from one file into the next has two <video>s, steered as one.
    const [va, vb] = reels.current = films.map((v, i) => { const [one, two] = els[i]!; return v ? (v.pieces[1] ? new SeamFilm([one!, two!], v.pieces[1].startS) : one!) : null }) as Pair<Playing | null>
    const e = engine.current = new ElementEngine({ stage: stage.current!, a: clip(0), b: clip(1), va, vb, ta: t, tb: lap.lap.t }, {
      moved: (p) => {
        if (now.timer) return
        const was = now.f, h = e.playing ? holdsIn(now.made.duo).find((x) => x.at > was && x.at <= p && x.at !== now.past) : undefined
        now.f = h ? h.at : Math.min(p, now.span[1])
        rate()
        if (h) stand(h)
        paint()
        showPlace(now.f)
      },
      aimed: (p) => { now.f = p; rate(); paint() },
      shown: () => { if (!now.ended) paint() },
      playing: (on) => { if (now.timer) return; setPlaying(on); if (!on && now.f >= now.span[1] - 1e-3) { now.f = now.span[1]; end(true) } },
    })
    e.loops = false
    const there = () => { if (!now.ended) paint() }, all = els.flat()
    for (const v of all) for (const k of ['seeked', 'loadeddata']) v.addEventListener(k, there)
    return () => { for (const v of all) for (const k of ['seeked', 'loadeddata']) v.removeEventListener(k, there); letGo(); e.close(); engine.current = null; for (const v of [va, vb]) if (v instanceof SeamFilm) v.close() }
  }, [])
  const end = (on: boolean) => { now.ended = on; setEnded(on) }
  const from = (p: number, play: boolean, hold: DuoHold | null = null) => {
    const e = engine.current
    if (!e) return
    letGo()
    now.hold = hold
    now.past = hold && hold.at
    if (e.playing) e.toggle()
    end(false)
    now.f = p
    showPlace(p)
    e.keep([...now.span])
    e.seek(p)
    if (play) e.toggle()
  }
  const toggle = () => { const e = engine.current; if (!e || making) return; if (now.timer) { letGo(); setPlaying(false) } else if (e.playing) e.toggle(); else if (now.ended || now.f >= now.span[1] - 1e-3) from(now.span[0], true); else { end(false); now.hold = null; e.toggle() } }
  // Another stretch is shown at once; the first by itself.
  const first = useRef(true), hand = useRef(false)
  useEffect(() => { now.span = span; from(span[0], !hand.current && !reducedMotion() && (first.current || playing || ended || part !== null)); first.current = false; hand.current = false }, [span])
  useEffect(() => { rate() }, [slow, slowSpan])
  useEffect(() => () => job.current?.cancel(), [])
  useEffect(() => { if (making && (now.timer || engine.current?.playing)) toggleOff() }, [making])
  const toggleOff = () => { if (now.timer) { letGo(); setPlaying(false) } else engine.current?.toggle() }
  useEffect(() => freeze((x) => ({ ...x, at: {} })), [slowPart])
  const froze = (x: Freezes, show?: string) => { freeze(x); const s = stops.find((y) => y.name === show); if (s) from(s.at, false, { at: s.at, s: x.s, name: `C${corner!.n} · ${s.name}`, says: [...s.says], drawn: x.at[s.name] ?? [[], []] }) }

  const choose = (p: number | null) => { if (making) return; pick(p); setSpan(p === null ? [0, 1] : spanOf(p)) }
  const { duo } = made, name = `pacer-${slug(who[0].name)}-v-${slug(who[1].name)}${whole ? '' : `-${slug(part === null ? stretchName(answer, span) : answer.parts[part]!.name)}`}.mp4`, secs = duoSeconds(duo), fps = duoFps(films.flatMap((v) => (v ? [v.fps ?? FPS] : [])), can60 && at60), bytes = duoBytes(duo, fps)
  const go = () => {
    set({ is: 'making', p: null })
    setExporting(true)
    const h = job.current = runExport({
      name,
      job: async (out) => {
        const [still, card] = await Promise.all([createImageBitmap(made.still), createImageBitmap(made.end)])
        return { job: { type: 'start', mode: 'duo', duo, films: films.map((v) => v?.chapters ?? null) as DuoJob['films'], smooth: can60 && at60, still, end: card, out, mph: U.mph, cb: HUE.cb }, move: [still, card] }
      },
      onProgress: (p) => set({ is: 'making', p }),
      said: (m) => `[duo] ${m.frames} frames in ${m.wallS.toFixed(2)} s (${m.encoder})`,
    })
    h.done.then(async (got) => {
      const file = async () => (got instanceof Blob ? got : got.getFile())
      set({ is: 'saved', line: `Saved: ${got instanceof Blob ? name : got.name}, ${mb((await file()).size)}`, name, file })
    }).catch((e) => set((e as Error).name === 'AbortError' ? { is: 'ready' } : { is: 'failed', line: why(e) })).finally(() => { job.current = null; setExporting(false) })
  }
  // What is chosen now is not what was saved: its size is said again.
  useEffect(() => set((s) => (s.is === 'saved' || s.is === 'failed' ? { is: 'ready' } : s)), [made, at60])
  const was = useRef(false)
  useLayoutEffect(() => { if (was.current !== making) { was.current = making; main.current?.focus() } }, [making])

  const chips = useRef<HTMLDivElement>(null), line = useRef<HTMLElement | null>(null)
  // On a phone it stood under the edge: made, and not a word of it (SRV-104.44).
  useEffect(() => { if (state.is === 'saved' || state.is === 'failed') line.current?.scrollIntoView({ block: 'nearest' }) }, [state.is])
  useEffect(() => { chips.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [part])

  // The row is on the first lap's clock.
  const clock = at[0] ?? t, t0 = clock[0]!, long = clock[clock.length - 1]! - t0, inRow = (p: number) => (atFraction(clock, p) - t0) / long, onLap = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : fractionAt(clock, t0 + v * long))
  const film = useMemo((): Film | null => (films[0] ? { pieces: films[0].pieces, close: () => {}, chapters: async () => films[0]!.chapters } : null), [])
  const p = making ? state.p : null, done = p?.total ? p.done / p.total : 0, able = canExport(), told = duo.last.told ?? duoGap(duo, span[1]), [w, h] = DUO_SHAPES[shape]
  // How far each picture can be moved in its frame.
  const slack = ([0, 1] as const).filter((i) => { const v = films[i], b = duo.panes.find((x) => x.lap === i); return v && b && !(i && b.align) && v.width / v.height > (b.w / b.h) * 1.02 })
  return (
    <div class="card-both clip duo" data-making={making ? '' : undefined}>
      <div class="card-view" ref={stage}>
        {films.flatMap((v, i) => (v?.pieces ?? []).map((p, k) => <video key={`${i}${k}`} class="duo-film" ref={(el) => { if (el) els[i]![k] = el }} src={p.url} muted playsInline preload="auto" disableRemotePlayback aria-hidden="true" tabIndex={-1} />))}
        <canvas ref={canvas} width={w * SCALE} height={h * SCALE} style={{ aspectRatio: `${w} / ${h}` }} role="img" aria-label={`Preview: ${who[0].name} and ${who[1].name}, ${made.duo.last.where}: ${told.first === null ? 'level' : `${who[told.first].name} ${duo.last.told ? 'quicker' : 'ahead'}`}, ${told.text}`} onClick={toggle} />
        {making ? null : <button type="button" class={`k-icon-btn on-media duo-play ${playing ? 'on' : ended ? 'end' : ''}`} aria-label={playing ? 'Pause' : ended ? 'Play again' : 'Play'} onClick={toggle}><Icon name={playing ? 'pause' : ended ? 'arrow-counter-clockwise' : 'play'} fill size={24} /></button>}
      </div>
      <div class="card-set">
        {eye ? <Segmented label="The two karts" options={[{ value: 'race', label: 'Started together' }, { value: 'place', label: 'At the same place' }]} value={props.race ? 'race' : 'place'} onChange={(v) => { if (!making) props.setRace?.(v === 'race') }} /> : null}
        {eye ? null : <><Strip film={film} from={t0} to={t0 + long} trace={slots[0].post.trace} at={inRow(f)} off={making} say={(v) => `${(v * long).toFixed(1)} s`} cut={[inRow(span[0]), inRow(span[1])]}
          onAt={(v) => from(Math.min(span[1], Math.max(span[0], onLap(v))), false)} onCut={([a, b]) => { hand.current = true; pick(null); setSpan([onLap(a), onLap(b)]) }} />
        <div class="k-chips" role="group" aria-label="Part of the lap" ref={chips}><Chip on={whole} onClick={() => choose(null)}>Whole lap</Chip>{answer.corners.map((c) => <Chip key={c.n} on={part === c.part} label={`Corner ${c.n}`} onClick={() => choose(c.part)}>C{c.n}</Chip>)}</div></>}
        {filmed ? <div class="card-looks" role="radiogroup" aria-label="Layout">{LAYOUTS.filter(([v]) => v === 'stack' || v === 'split' || filmed > 1).map(([v, said]) => <button key={v} type="button" role="radio" aria-checked={v === layout} onClick={() => { if (!making) setLayout(v) }}><i class={`duo-${v}`} />{said}</button>)}</div> : <p class="k-meta">No video on these laps: a clip of the map.</p>}
        <Segmented label="Shape" options={(Object.keys(DUO_SHAPES) as DuoShape[]).map((s) => ({ value: s, label: s }))} value={shape} onChange={(s) => { if (!making) setShape(s) }} />
        <Shows label="Options" off={making} of={[
          ...(slowSpan ? [{ key: 'slow', label: 'Slow motion', on: slow, set: setSlow }] : []),
          ...(filmed ? [{ key: 'map', label: 'Map', on: map, set: setMap }] : []),
          ...(filmed && stops.length ? [{ key: 'hold', label: 'Freeze', on: !!Holds && !!Object.keys(frozen.at).length, set: (on: boolean) => { if (!on) return froze({ ...frozen, at: {} }); void import('./DuoHolds').then((m) => { setHolds(m); froze({ ...frozen, at: { Apex: [[], []] } }, 'Apex') }, console.error) } }] : []),
        ]} />
        {Holds && Object.keys(frozen.at).length ? <Holds.DuoHolds stops={stops} is={frozen} on={froze} off={making} duo={duo} canvas={canvas} films={films} names={[who[0].name, who[1].name]} /> : null}
        {can60 ? <Segmented label="Pictures a second" options={[{ value: '30', label: '30 fps' }, { value: '60', label: '60 fps' }]} value={at60 ? '60' : '30'} onChange={(v) => { if (!making) set60(v === '60') }} /> : null}
        {slack.map((i) => (
          <label key={i} class="duo-crop"><span>{ofName(who[i].name, 'picture')}</span><input type="range" min={0} max={1} step={0.01} value={crops[i]} disabled={making} aria-label={`${ofName(who[i].name, 'picture')}, left to right`} aria-valuetext={`${Math.round(100 * crops[i]!)}% from the left`} onInput={(e) => { const v = Number(e.currentTarget.value); setCrops((c) => (i ? [c[0], v] : [v, c[1]])) }} /></label>
        ))}
        <div class="card-acts">
          {making ? <>
            <div class="card-run" role="progressbar" aria-label="Making the clip" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(done * 100)}><i style={{ width: `${done * 100}%` }} /><span>{p ? `${Math.round(done * 100)}%` : 'Choose where to save…'}</span></div>
            <button type="button" key="cancel" class="k-btn" ref={main} onClick={() => job.current?.cancel()}>Cancel</button>
          </> : <>
            <button type="button" key="save" class="k-btn primary big card-go" ref={main} disabled={!able} onClick={go}><Icon name="download-simple" size={20} />Save {secs.toFixed(1)} s</button>
            {state.is === 'saved' ? <ShareButton name={state.name} type={MP4} file={state.file} /> : null}
          </>}
        </div>
        <p class="card-said" ref={(e) => { line.current = e }}><span role="status">{able ? state.is === 'saved' ? `${state.line}${eye?.to ? `. Send it to ${eye.to} with any messenger` : ''}` : `${eye?.to ? `Save it, then send it to ${eye.to} with any messenger. ` : ''}About ${Math.max(1, Math.round(bytes / 1e6))} MB, ${Math.round(fps)} pictures a second` : 'This browser cannot make a video.'}</span>{state.is === 'failed' ? <span class="soc-err" role="alert">{state.line}</span> : null}</p>
      </div>
    </div>
  )
}

/** Until both videos are files: a sample's is drawn first. */
function DuoClip(props: { of: () => Promise<DuoOf> }) {
  const [got, set] = useState<{ of: DuoOf; films: Films; faces: Pair<HTMLImageElement>; who: Pair<DuoWho> } | null>(null), [bad, fail] = useState<string | null>(null), [race, setRace] = useState(true)
  useEffect(() => {
    let gone = false, films: Films | null = null
    void (async () => {
      const of = await props.of(), names = namesOf(of.slots), who = of.slots.map((x, i) => ({ ...(i && of.hand ? { name: of.hand.name, took: of.hand.took } : { name: names[i]! }), seed: x.post.author.avatarSeed, lapTimeS: x.post.lapTimeS, sample: sampleLap(x) })) as Pair<DuoWho>
      // A video that can't be had is a lap on the map.
      const all = await Promise.all([facesOf(who), ...of.slots.map((x, i) => (i && of.hand ? Promise.resolve(of.hand.film) : filmOf(x, () => gone).catch((e) => { console.warn('[duo] no video:', e); return null })))] as const)
      films = [all[1]!, all[2]!]
      if (gone) films.forEach((v) => v?.close())
      else set({ of, films, faces: all[0], who })
    })().catch((e) => { if (!gone) fail(why(e)) })
    return () => { gone = true; films?.forEach((v) => v?.close()) }
  }, [])
  if (bad) return <p class="soc-err" role="alert">{bad}</p>
  return got ? got.of.hand ? <Maker key={String(race)} {...got} race={race} setRace={setRace} /> : <Maker {...got} /> : <div class="card-both clip duo" aria-busy="true"><div class="card-view duo-wait"><p role="status">Preparing the videos</p></div><div class="card-set"><span class="k-skel duo-w1" /><span class="k-skel duo-w2" /><span class="k-skel duo-w2" /></div></div>
}

const open = (from: HTMLElement, of: () => Promise<DuoOf>, title = 'Save a clip') => openSheet(from, title, () => <DuoClip of={of} />)
/** Of two laps on the comparison's table, with its own answer. */
export const duoOf = (from: HTMLElement, of: DuoOf): void => open(from, async () => of)
/** Of what is still to be put together. */
export const duoLater = (from: HTMLElement, of: () => Promise<DuoOf>, title: string): void => open(from, of, title)
/** Of any two laps here, by their names: `ref` is the one the other is held against. `base`: as in analyses/compared.ts. `at`: the part that is meant, in the metres of `ref`: from C6 a clip of C2 was offered (SRV-104.37). */
export const duoOfIds = (from: HTMLElement, ref: string, lap: string, base: 0 | 1 = 0, at?: { atM: number; toM?: number }): void => open(from, async () => {
  const [a, b] = await Promise.all([slotOf(ref), slotOf(lap)])
  if (!a || !b) throw new Error('One of the two laps is not here any more.')
  const no = fits(a, b)
  if (no) throw new Error(no)
  const slots: Pair<Slot> = [a, b], [ta, tb, outline] = await Promise.all([telemetryFor(a), telemetryFor(b), outlineFor(slots)])
  const answer = await askCompare({ laps: [ta, tb], ref: base, outline }), f = at && (at.atM + (at.toM ?? at.atM)) / 2 / a.post.trace.lengthM, part = f === undefined ? -1 : answer.parts.findIndex((p) => f >= p.from && f <= p.to)
  return { slots, at: [0, 1], answer, ...(part < 0 ? {} : { part }) }
})
