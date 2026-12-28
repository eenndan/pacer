// "Vertical clip" (WEB-128, its editor made anew in WEB-218): a lap, or one corner of it, as an upright MP4 to post somewhere. The preview is painted by
// the function the export worker paints with (export/vertical.ts), over the same video at the same crop.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { HUE, U, lapTime } from '../app/format'
import { canExport, runExport, type RunHandle } from '../export/run'
import { left } from '../export/eta'
import { uprightS, uprightTook } from '../export/estimate'
import { leftOf } from '../export/job'
import type { ExportProgress } from '../export/protocol'
import { CLIP_H, CLIP_W, type Course, type Crop, cropped, momentAt, paintVertical } from '../export/vertical'
import type { ChapterFile, Lap, Session } from '../contracts'
import { setExporting } from '../exporting'
import type { LapPost } from '../social/contracts'
import { atFraction } from '../social/maths'
import { useMedia } from '../social/ui'
import { ShareButton, Shows, mb, openSheet, why } from './dialog'
import { Chip } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { Screen } from './screen'
import { Strip } from './Strip'
import { filmAway } from '../analysis/beside'
import { postedOf } from '../social/posted'
import { type ClipShown, type Layout, PARTS, CLIP_PARTS, layOut, optional, partsOf } from './paint'
import { type Reel, openReel, reelOf } from './reel'

const MP4 = 'video/mp4'
/** A corner is shown with this much before it and after it, s: the braking, and the way out. */
const LEAD_S = 1.5
/** The preview's pixels to the clip's. */
const SCALE = 0.5

type State = { is: 'ready' } | { is: 'making'; p: ExportProgress | null } | { is: 'saved'; line: string; name: string; file: () => Promise<Blob> } | { is: 'failed'; line: string }

const LAYOUTS: [Layout, string][] = [['over', 'Full'], ['below', 'Split'], ['map', 'Map']]

/** `waiting`: the lap is to have a video, and has not yet. */
function Clip(props: { reel: Reel; waiting: boolean; /** It has one, which this browser cannot reach. */ away?: boolean; /** How far its video is, 0 to 1. */ part?: number | null; busy?: { current: boolean } }) {
  const { reel } = props, { facts, film } = reel, lap = facts.a.trace
  const canvas = useRef<HTMLCanvasElement>(null), job = useRef<RunHandle | null>(null), main = useRef<HTMLButtonElement>(null)
  const [layout, setLayout] = useState<Layout>(film ? 'over' : 'map')
  const [show, setShow] = useState<ClipShown>({ track: true, tags: true, driver: true, record: false, map: true, speed: true })
  const [crop, setCrop] = useState<Crop>({ x: 0.5, y: 0.5, zoom: 1 })
  const [sound, setSound] = useState(!facts.demo)
  const [corners, setCorners] = useState<Awaited<ReturnType<Reel['corners']>>>([])
  const [cut, setCut] = useState<[number, number]>([0, 1]), [which, pick] = useState<number | null>(null)
  const [at, setAt] = useState(0.25)   // of the lap
  const [state, set] = useState<State>({ is: 'ready' })
  const [, redraw] = useState(0)
  const making = state.is === 'making', filmed = layout !== 'map'

  const course = useMemo((): Course => ({ at: filmed ? reel.at : lap.t, t: lap.t, speed: lap.speed }), [filmed])
  const corner = corners.find((c) => c.n === which), start = Math.max(0, course.at[0]!), end = course.at[course.at.length - 1]!, whole = end - start
  const from = start + cut[0] * whole, to = cut[1] === 1 ? end : start + cut[1] * whole
  /** A corner, with the braking before it and the way out; null: the whole lap. */
  const around = (c: (typeof corners)[number] | null) => {
    const f = (at: number, by: number) => Math.min(1, Math.max(0, (atFraction(course.at, at) + by - start) / whole)), next: [number, number] = c ? [f(c.enter, -LEAD_S), f(c.exit, LEAD_S)] : [0, 1]
    pick(c?.n ?? null)
    setCut(next)
    setAt(c ? (next[0] + next[1]) / 2 : 0.25)
  }
  const { still, look } = useMemo(() => layOut(facts, layout, show, corner ? `Corner ${corner.n}` : null), [layout, show, corner])
  const now = start + at * whole

  const screen = useMemo(() => film && new Screen(film, () => redraw((n) => n + 1)), [])
  useEffect(() => () => { screen?.close(); film?.close(); job.current?.cancel() }, [])
  useEffect(() => { reel.corners().then(setCorners, (e) => console.warn('[clip] no corners:', e)) }, [])
  useEffect(() => { if (filmed) screen?.at(now) }, [now, filmed])
  useEffect(() => {
    const c = canvas.current!.getContext('2d', { alpha: false })!
    c.setTransform(SCALE, 0, 0, SCALE, 0, 0)
    paintVertical(c, { ...look, crop }, course, still, filmed ? screen!.picture : null, momentAt(course, now, at === 1))
  })

  // How far the picture can go in its box, in the clip's pixels: none, and there is nothing to move.
  const pic = filmed ? screen?.picture : null, room = pic && look.box ? cropped(pic.w, pic.h, CLIP_W, look.box.h, crop) : null
  const slack = { x: room ? pic!.w * room.k - CLIP_W : 0, y: room ? pic!.h * room.k - look.box!.h : 0 }
  const move = (dx: number, dy: number) => {
    const to = (v: number, d: number, room: number) => (room > 1 ? Math.min(1, Math.max(0, v - d / room)) : v)
    setCrop((c) => ({ ...c, x: to(c.x, dx, slack.x), y: to(c.y, dy, slack.y) }))
  }
  const drag = (e: PointerEvent) => {
    const el = e.currentTarget as HTMLElement
    if (el.hasPointerCapture(e.pointerId)) { const k = CLIP_W / el.getBoundingClientRect().width; move(e.movementX * k, e.movementY * k) }
  }

  const name = `pacer-lap-${lapTime(facts.a.lapTimeS).replace(':', '.')}${corner ? `-c${corner.n}` : ''}-vertical.mp4`
  const go = () => {
    set({ is: 'making', p: null })
    setExporting(true)
    const h = job.current = runExport({
      name,
      job: async (out) => {
        const chapters = filmed ? await film!.chapters(from, to) : [], picture = await createImageBitmap(still)
        return { job: { type: 'start', mode: 'vertical', chapters, course, look: { ...look, crop }, still: picture, from, to, finish: to === course.at[course.at.length - 1], sound: filmed && sound, out, mph: U.mph, cb: HUE.cb }, move: [picture] }
      },
      onProgress: (p) => set({ is: 'making', p }),
      said: (m) => (uprightTook((to - from) / m.wallS, filmed), `[vertical] ${m.frames} frames in ${m.wallS.toFixed(2)} s (${m.encoder}), ${((to - from) / m.wallS).toFixed(2)}x real time`),
    })
    h.done.then(async (made) => {
      const file = async () => (made instanceof Blob ? made : made.getFile())
      set({ is: 'saved', line: `Saved: ${made instanceof Blob ? name : made.name}, ${mb((await file()).size)}`, name, file })
    }).catch((e) => set((e as Error).name === 'AbortError' ? { is: 'ready' } : { is: 'failed', line: why(e) }))
      .finally(() => { job.current = null; setExporting(false) })
  }
  // The button that was pressed is another one now: the focus stays in its place.
  if (props.busy) props.busy.current = making
  const was = useRef(false)
  useLayoutEffect(() => { if (was.current !== making) { was.current = making; main.current?.focus() } }, [making])

  const p = making ? state.p : null, part = p?.total ? p.done / p.total : 0, able = canExport(), secs = (to - from).toFixed(1), zoom = (by: number) => setCrop((c) => ({ ...c, zoom: Math.min(3, Math.max(1, c.zoom + by)) }))
  return (
    <div class="card-both clip" data-making={making ? '' : undefined}>
      <div class="card-view"><canvas ref={canvas} width={CLIP_W * SCALE} height={CLIP_H * SCALE} class={filmed ? 'grab' : undefined} style={{ aspectRatio: '9 / 16' }} role="img" aria-label={`Preview: ${lapTime(facts.a.lapTimeS)}, ${secs} s`}
        onPointerDown={(e) => { if (e.button === 0 && filmed && !making) e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={drag} />
        {filmed && !making ? <div class="card-zoom">
          <button type="button" class="k-icon-btn on-media" aria-label="Nearer" disabled={crop.zoom >= 3} onClick={() => zoom(0.25)}><Icon name="plus" size={20} /></button>
          <button type="button" class="k-icon-btn on-media" aria-label="Wider" disabled={crop.zoom <= 1} onClick={() => zoom(-0.25)}><Icon name="arrows-out" size={20} /></button>
          {slack.x > 1 ? <><button type="button" class="k-icon-btn on-media" aria-label="Move the picture left" onClick={() => move(-90, 0)}><Icon name="caret-left" size={20} /></button><button type="button" class="k-icon-btn on-media" aria-label="Move the picture right" onClick={() => move(90, 0)}><Icon name="caret-right" size={20} /></button></> : null}
          {slack.y > 1 ? <><button type="button" class="k-icon-btn on-media" aria-label="Move the picture up" onClick={() => move(0, -90)}><Icon name="caret-up" size={20} /></button><button type="button" class="k-icon-btn on-media" aria-label="Move the picture down" onClick={() => move(0, 90)}><Icon name="caret-down" size={20} /></button></> : null}
        </div> : null}
      </div>
      <div class="card-set">
        <Strip film={film} from={start} to={end} trace={lap} at={at} onAt={setAt} cut={cut} off={making} say={(v) => `${(v * whole).toFixed(1)} s`}
          onCut={(c) => { setAt(c[0] !== cut[0] ? c[0] : c[1]); setCut(c); pick(null) }} />
        <div class="k-chips" role="group" aria-label="Part of the lap"><Chip on={cut[0] === 0 && cut[1] === 1} onClick={() => { if (!making) around(null) }}>Whole lap</Chip>{corners.map((c) => <Chip key={c.n} on={which === c.n} label={`Corner ${c.n}`} onClick={() => { if (!making) around(c) }}>C{c.n}</Chip>)}</div>
        {film ? <Looks value={layout} set={(l) => { if (!making) setLayout(l) }} /> : <p class="k-meta">{props.waiting ? `The lap's video is still being made${props.part ? `, ${Math.round(props.part * 100)}% so far` : ''}. It comes here by itself; until then this is a clip of its map.` : props.away ? 'The film of this lap is not at hand: a clip of its map. For the picture, choose the film in the analysis first.' : 'No video on this lap: a clip of its map.'}</p>}
        <Shows label="Shown" off={making} of={[
          ...CLIP_PARTS.filter((k) => partsOf(facts).includes(k) && optional(facts)(k)).map((k) => ({ key: k as string, label: PARTS[k], on: show[k], set: (on: boolean) => setShow({ ...show, [k]: on }) })),
          { key: 'speed', label: 'Speed', on: show.speed, set: (speed) => setShow({ ...show, speed }) },
          ...(filmed ? [{ key: 'map', label: 'Map', on: show.map, set: (map: boolean) => setShow({ ...show, map }) }] : []),
          ...(filmed && !facts.demo ? [{ key: 'sound', label: 'Sound', on: sound, set: setSound }] : []),
        ]} />
        {screen?.bad && filmed ? <p class="k-meta">This browser can't show the video here: check the clip once it is saved.</p> : null}
        {making || state.is === 'saved' ? null : <p class="k-meta">{secs} s of video.{((s) => (s === null ? ' How long saving takes shows a few seconds into it.' : ` Saving takes ${left(s).replace(/^(a few seconds|about .*) left$/, '$1')}.`))(filmed ? uprightS(to - from) : null)}</p>}
        <div class="card-acts">
          {making ? <>
            <div class="card-run" role="progressbar" aria-label="Making the clip" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)}><i style={{ width: `${part * 100}%` }} /><span>{p ? [`${Math.round(part * 100)}%`, leftOf(p)].filter(Boolean).join(' · ') : 'Choose where to save…'}</span></div>
            <button type="button" key="cancel" class="k-btn" ref={main} onClick={() => job.current?.cancel()}>Cancel</button>
          </> : <>
            <button type="button" key="save" class="k-btn primary big card-go" ref={main} disabled={!able} onClick={go}><Icon name="download-simple" size={20} />Save clip</button>
            {state.is === 'saved' ? <ShareButton name={state.name} type={MP4} file={state.file} /> : null}
          </>}
        </div>
        <p class="card-said"><span role="status">{able ? state.is === 'saved' ? state.line : null : 'This browser cannot make a video.'}</span>{state.is === 'failed' ? <span class="soc-err" role="alert">{state.line}</span> : null}</p>
      </div>
    </div>
  )
}
const Looks = (props: { value: Layout; set: (l: Layout) => void }) => (
  <div class="card-looks" role="radiogroup" aria-label="Style">{LAYOUTS.map(([v, said]) => <button key={v} type="button" role="radio" aria-checked={v === props.value} onClick={() => props.set(v)}><i class={v} />{said}</button>)}</div>
)

const open = (from: HTMLElement, reel: Reel, waiting = false, away = false) => openSheet(from, 'Save a video', () => <Clip reel={reel} waiting={waiting} away={away} />)
/** Of a post whose video is still on its way: it is taken as soon as it is there, unless the clip of the map is being saved (SRV-100: three of three waited here, closed it and opened it again). */
function OfPost({ p }: { p: LapPost }) {
  const { media, fraction } = useMedia(p), busy = useRef(false), had = useRef({ p: { ...p }, n: 0 })   // as it was: `useMedia` writes what comes into the lap itself, and then the two never differed ("No video on this lap" under a film that had just come)
  if (media && media.state !== had.current.p.media?.state && !busy.current) had.current = { p: { ...p, media }, n: had.current.n + 1 }
  const x = had.current, reel = useMemo(() => reelOf(x.p), [x.p])
  return <Clip key={x.n} reel={reel} waiting={x.p.media?.state === 'preparing'} part={fraction} busy={busy} />
}
export const clipOf = (from: HTMLElement, p: LapPost): void => void openSheet(from, 'Save a video', () => <OfPost p={p} />)
export const clipOfOpen = async (from: HTMLElement, s: Session, files: ChapterFile[], lap: Lap): Promise<void> => {
  const posted = filmAway(s) ? await postedOf(s, lap.n) : null
  if (posted) clipOf(from, posted); else open(from, await openReel(s, files, lap), false, filmAway(s))
}
