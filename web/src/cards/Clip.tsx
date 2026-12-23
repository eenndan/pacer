// "Save a vertical clip…" (WEB-128): a lap, or one corner of it, as an upright MP4 to post somewhere. The preview is painted by
// the function the export worker paints with (export/vertical.ts), over the same video at the same crop.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { HUE, U, lapTime } from '../app/format'
import { canExport, runExport, type RunHandle } from '../export/run'
import type { ExportProgress } from '../export/protocol'
import { CLIP_H, CLIP_W, type Course, type Crop, cropped, momentAt, paintVertical, type Picture } from '../export/vertical'
import type { ChapterFile, Lap, Session } from '../contracts'
import { setExporting } from '../exporting'
import type { LapPost } from '../social/contracts'
import { atFraction } from '../social/maths'
import { Check, ShareButton, mb, openSheet, why } from './dialog'
import { type ClipShown, type Layout, PARTS, CLIP_PARTS, layOut, optional, partsOf } from './paint'
import { type Film, type Reel, openReel, reelOf } from './reel'

const MP4 = 'video/mp4'
/** A corner is shown with this much before it and after it, s: the braking, and the way out. */
const LEAD_S = 1.5
/** The preview's pixels to the clip's. */
const SCALE = 0.5

/** The film's picture at a moment, one seek at a time and only the latest asked for. */
class Screen {
  private readonly v = Object.assign(document.createElement('video'), { muted: true, preload: 'auto', playsInline: true })
  private url = ''
  private want: number | null = null
  private busy = false
  bad = false
  constructor(private readonly film: Film, shown: () => void) {
    this.v.addEventListener('loadeddata', () => { this.busy = false; this.pump(); shown() })
    this.v.addEventListener('seeked', () => { this.busy = false; shown(); this.pump() })
    this.v.addEventListener('error', () => { if (this.url) { this.bad = true; this.busy = false; shown() } })
  }
  at(s: number): void {
    this.want = s
    this.pump()
  }
  private pump(): void {
    if (this.busy || this.bad || this.want === null) return
    const s = this.want, p = this.film.pieces.filter((x) => x.startS <= s).at(-1) ?? this.film.pieces[0]!
    this.busy = true
    if (p.url !== this.url) {   // its first frame first, then the place asked for
      this.v.src = this.url = p.url
      return
    }
    this.want = null
    this.v.currentTime = Math.max(0, s - p.startS) + 0.001
  }
  get picture(): Picture | null {
    return this.v.readyState >= 2 ? { src: this.v, w: this.v.videoWidth, h: this.v.videoHeight } : null
  }
  close(): void {
    this.url = ''
    this.v.removeAttribute('src')
    this.v.load()
  }
}

type State = { is: 'ready' } | { is: 'making'; p: ExportProgress | null } | { is: 'saved'; line: string; name: string; file: () => Promise<Blob> } | { is: 'failed'; line: string }

const LAYOUTS: [Layout, string][] = [['over', 'Video, data over it'], ['below', 'Video, data below it'], ['map', 'The map alone']]

/** `waiting`: the lap is to have a video, and has not yet. */
function Clip(props: { reel: Reel; waiting: boolean; close: () => void }) {
  const { reel, close } = props, { facts, film } = reel, lap = facts.a.trace
  const canvas = useRef<HTMLCanvasElement>(null), job = useRef<RunHandle | null>(null), main = useRef<HTMLButtonElement>(null)
  const [layout, setLayout] = useState<Layout>(film ? 'over' : 'map')
  const [show, setShow] = useState<ClipShown>({ track: true, tags: true, driver: true, record: false, map: true, speed: true })
  const [crop, setCrop] = useState<Crop>({ x: 0.5, y: 0.5, zoom: 1 })
  const [sound, setSound] = useState(!facts.demo)
  const [corners, setCorners] = useState<Awaited<ReturnType<Reel['corners']>>>([])
  const [which, pick] = useState('')
  const [at, setAt] = useState(0.25)   // of the stretch
  const [state, set] = useState<State>({ is: 'ready' })
  const [, redraw] = useState(0)
  const making = state.is === 'making', filmed = layout !== 'map'

  const course = useMemo((): Course => ({ at: filmed ? reel.at : lap.t, t: lap.t, speed: lap.speed }), [filmed])
  const corner = corners.find((c) => String(c.n) === which)
  const [from, to] = useMemo(() => {
    const a = Math.max(0, course.at[0]!), b = course.at[course.at.length - 1]!
    return corner ? [Math.max(a, atFraction(course.at, corner.enter) - LEAD_S), Math.min(b, atFraction(course.at, corner.exit) + LEAD_S)] : [a, b]
  }, [course, corner])
  const { still, look } = useMemo(() => layOut(facts, layout, show, corner ? `Corner ${corner.n}` : null), [layout, show, corner])
  const now = from + at * (to - from)

  const screen = useMemo(() => film && new Screen(film, () => redraw((n) => n + 1)), [])
  useEffect(() => () => { screen?.close(); film?.close(); job.current?.cancel() }, [])
  useEffect(() => { reel.corners().then(setCorners, (e) => console.warn('[clip] no corners:', e)) }, [])
  useEffect(() => { if (filmed) screen?.at(now) }, [now, filmed])
  useEffect(() => {
    const c = canvas.current!.getContext('2d', { alpha: false })!
    c.setTransform(SCALE, 0, 0, SCALE, 0, 0)
    paintVertical(c, { ...look, crop }, course, still, filmed ? screen!.picture : null, momentAt(course, now, at === 1 && to === course.at[course.at.length - 1]))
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
      said: (m) => `[vertical] ${m.frames} frames in ${m.wallS.toFixed(2)} s (${m.encoder}), ${((to - from) / m.wallS).toFixed(2)}x real time`,
    })
    h.done.then(async (made) => {
      const file = async () => (made instanceof Blob ? made : made.getFile())
      set({ is: 'saved', line: `Saved: ${made instanceof Blob ? name : made.name}, ${mb((await file()).size)}`, name, file })
    }).catch((e) => set((e as Error).name === 'AbortError' ? { is: 'ready' } : { is: 'failed', line: why(e) }))
      .finally(() => { job.current = null; setExporting(false) })
  }
  // The button that was pressed is another one now: the focus stays in its place.
  const was = useRef(false)
  useEffect(() => { if (was.current !== making) { was.current = making; main.current?.focus() } }, [making])

  const slide = (label: string, v: number, on: (v: number) => void, off: boolean, lo = 0, hi = 1) => (
    <label>{label}<input type="range" min={lo} max={hi} step="any" value={v} disabled={off || making} onInput={(e) => on(Number(e.currentTarget.value))} /></label>
  )
  const p = making ? state.p : null, part = p?.total ? p.done / p.total : 0, able = canExport()
  const secs = (to - from).toFixed(1)
  return (
    <div class="soc-sheet card-sheet" data-making={making ? '' : undefined}>
      <h2>Save a vertical clip</h2>
      <div class="card-both">
        <div>
          <div class="card-view"><canvas ref={canvas} width={CLIP_W * SCALE} height={CLIP_H * SCALE} class={filmed ? 'grab' : undefined} style={{ aspectRatio: '9 / 16' }} role="img" aria-label={`Preview: ${lapTime(facts.a.lapTimeS)}, ${secs} s`}
            onPointerDown={(e) => { if (e.button === 0 && filmed && !making) e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={drag} /></div>
          {slide('Preview at', at, setAt, false)}
        </div>
        <div class="card-set">
          <label>Part of the lap<select value={which} disabled={making} onChange={(e) => pick(e.currentTarget.value)}><option value="">The whole lap</option>{corners.map((c) => <option key={c.n} value={String(c.n)}>Corner {c.n}</option>)}</select></label>
          {film ? <label>Picture<select value={layout} disabled={making} onChange={(e) => setLayout(e.currentTarget.value as Layout)}>{LAYOUTS.map(([v, said]) => <option key={v} value={v}>{said}</option>)}</select></label>
            : <p class="note">{props.waiting ? "The lap's video isn't ready yet, so this clip is of its map." : 'This lap has no video, so its clip is of its map.'}</p>}
          {filmed ? <>
            {slide('Zoom', crop.zoom, (zoom) => setCrop({ ...crop, zoom }), !pic, 1, 3)}
            {slide('Left to right', crop.x, (x) => setCrop({ ...crop, x }), slack.x <= 1)}
            {slide('Up and down', crop.y, (y) => setCrop({ ...crop, y }), slack.y <= 1)}
          </> : null}
          <fieldset class="card-parts"><legend>Shown</legend>
            {CLIP_PARTS.filter((k) => partsOf(facts).includes(k) && optional(facts)(k)).map((k) => <Check key={k} on={show[k]} off={making} set={(on) => setShow({ ...show, [k]: on })}>{PARTS[k]}</Check>)}
            <Check on={show.speed} off={making} set={(speed) => setShow({ ...show, speed })}>Speed</Check>
            {filmed ? <Check on={show.map} off={making} set={(map) => setShow({ ...show, map })}>Map</Check> : null}
            {filmed && !facts.demo ? <Check on={sound} off={making} set={setSound}>Sound</Check> : null}
          </fieldset>
        </div>
      </div>
      <p class="note">{secs} s, 1080 × 1920. Made here and saved on this computer; nothing is sent.{filmed ? (facts.demo ? " In it: the demo's drawn film, which has no sound." : ` In it: what the camera saw${sound ? ' and heard' : ''}.`) : ''}{screen?.bad && filmed ? " This browser can't show the video here, so check the clip once it is saved." : ''}</p>
      <div class="soc-acts">
        {making ? <>
          <div class="card-run" role="progressbar" aria-label="Making the clip" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)}><i style={{ width: `${part * 100}%` }} />
            <span>{p ? `Making the clip ${Math.round(part * 100)}%` : 'Choose where to save…'}</span></div>
          <button type="button" key="cancel" ref={main} onClick={() => job.current?.cancel()}>Cancel</button>
        </> : <>
          <button type="button" key="save" class="primary" ref={main} disabled={!able} onClick={go}>Save…</button>
          {state.is === 'saved' ? <ShareButton name={state.name} type={MP4} file={state.file} /> : null}
          <button type="button" onClick={close}>Close</button>
        </>}
      </div>
      <p class="card-said"><span role="status">{able ? state.is === 'saved' ? state.line : null : 'This browser cannot make a video. Chrome, Edge, Safari and Firefox on a computer can.'}</span>{state.is === 'failed' ? <span class="soc-err" role="alert">{state.line}</span> : null}</p>
    </div>
  )
}

const open = (from: HTMLElement, reel: Reel, waiting = false) => openSheet(from, 'Save a vertical clip', (close) => <Clip reel={reel} waiting={waiting} close={close} />)
export const clipOf = (from: HTMLElement, p: LapPost): void => open(from, reelOf(p), p.media?.state === 'preparing')
export const clipOfOpen = async (from: HTMLElement, s: Session, files: ChapterFile[], lap: Lap): Promise<void> => open(from, await openReel(s, files, lap))
