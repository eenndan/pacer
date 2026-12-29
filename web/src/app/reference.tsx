// WEB-155: a reference from ANOTHER recording, inside the analysis — the desktop's Coaching ▸ Load reference recording…,
// Clear reference and Compare vs reference recording, and the Library's "Use as reference" (studio/app.py,
// studio/library_controller.py, CompareController's cross branch). A lazy chunk, fetched when the page is idle after the
// first frame; the maths and the words are analysis/crossRef.ts's.
//
//   * The panel at the page's foot lists the recordings kept in this browser, or takes a file. One kept with its Session is
//     read from the store, as it was left (its own moved start line with it); any other is read by a scan worker of its own.
//     The open recording is not touched, and what is loaded here is not kept.
//   * While a reference is loaded the chart's Δ and dashed curve are its best lap's, and the map's thin line its racing line,
//     put over the views' own answers on their instances. A lap picked with "vs" goes first while it is picked.
//   * Comparing: pane B plays the reference's footage (ComparePane's `cross`), the ghost is that kart where pane B's
//     picture has it. Another pair picked, a pass played, Clear or a moved line ends it; the reference stays through a
//     moved line, laid over the new laps (CentralView._retime ends any compare and keeps the reference).

import { LANG } from '../kit/lang'
import { ownFilm } from '../store/ownFilm'
import { useEffect, useState } from 'preact/hooks'
import { cols } from '../analysis/compare'
import { type CrossRef, crossPlace, crossRef, deltaToRef, deltaToRefShown, gapNeutral, lapRotation, paneBCaption, refChip, refCorners, refCurves, refChoiceLabel, refDeltaShown, refElapsedAtPlace,
  refGhost, refLine, rowRefusal, seamCaption, sharesChapters, UNVERIFIED_TIP } from '../analysis/crossRef'
import type { LapDelta } from '../analysis/delta'
import { interpAt } from '../analysis/lag'
import type { ChapterFile, Lap, Session } from '../contracts'
import { bind, covers, filmless } from '../analysis/beside'
import { reacquire } from '../store/recent'
import { type ChapterRef, hasHandles, listSessions, loadCached, nameOf, trackAt, refsOf, type SessionRecord, storedSectors } from '../store/sessions'
import type { ScanRequest, ScanWorkerMessage, SectorsWorkerMessage } from '../worker/scan.worker'
import scanWorkerUrl from '../worker/scan.worker?worker&url'
import { coreUrl } from './boot'
import { THEME } from './canvas'
import type { CrossPane } from './ComparePane'
import { lapTime } from './format'
import { mapSectors, markerIdx } from './marker'
import type { SpeedChartView } from './speedChartView'
import { pickedRef, refLapOf, store } from './store'
import type { TrackMapView } from './trackMapView'
import './reference.css'

const LOAD_TIP = "Race a friend's GoPro: pick another recording of this track (yours or a friend's) to compare side-by-side — its best lap becomes the "
  + "Δ / map reference instead of this session's own best lap. The track is matched by GPS location, so it works even when the track isn't in the database."
const COMPARE_TIP = "Side-by-side: this recording's lap (left) vs the loaded reference recording's lap (right), each playing its own footage."
const CLEAR_TIP = "Revert the Δ / map reference to this session's own best lap"
const UNAVAILABLE = "The reference recording's lap could not be set up for compare."
const OVERTAKEN = 'Reference not loaded — you opened another recording while it was loading.'
const ROWS = 30 // so many are listed until the rest is asked for

interface Got { x: CrossRef; chapters: ChapterRef[]; files: ChapterFile[] | null; rec: SessionRecord | null; fps: number }

let s: Session | null = null
let mine: ChapterFile[] = []
let setPane: ((p: CrossPane | null) => void) | null = null
let got: Got | null = null
let on = false
let prefer = false // C goes back into this comparison (CompareController._prefer_cross)
let bN = 0
let tB: number | null = null // pane B's picture, seconds into its lap
let said = '' // the line under the title
let token = 0
let lines = ''
let pick: 'load' | 'picture' | null = null // what the file chooser was opened for
let lost = false // the reference's stored link led nowhere: the files are asked for
let tick: () => void = () => {}

const say = (text: string): void => { said = text; tick() }
/** WEB-171: the reference for who else measures against it: Stats ▸ Lap corners, the full screen's readout, the lap table's foot. */
function publish(): void {
  const x = got?.x
  if (x && corners?.x !== x) corners = { x, list: null }
  const c = corners!, b = bN
  store.set({ reference: x ? { label: x.label, get corners() { return (c.list ??= refCorners(x)) }, gap: (n, t) => deltaToRefShown(x, n, t), curves: (n) => refCurves(x, n),
    pair: on && got!.files && filmed(got!) ? { n: b, session: x.ref, files: got!.files, place: (a) => crossPlace(x, a, b) } : null } : null })
}
let corners: { x: CrossRef; list: ReturnType<typeof refCorners> } | null = null // kept: publish() also tells which of its laps is shown
const keeping = (): string => (got ? `Keeping the loaded reference (${got.x.label}).` : 'Keeping the local best lap.')

// ---- the chart and the map ------------------------------------------------------------------------------------------
/** What is set on the chart's view beside its public face. */
interface Chart { session: Session | null; primary: Lap | null; secondary: Lap | null; compare: boolean; neutral: boolean; delta: LapDelta | null; deltaAtSample?: (s: Session, lap: Lap, i: number) => number | null }
interface Layered { canvas: HTMLCanvasElement; layer: HTMLCanvasElement | null; size: { dpr: number }; session: Session | null }
type SetLaps = (a: number | null, b?: number | null, flag?: boolean) => void
const chart = (): SpeedChartView | undefined => document.querySelector<HTMLCanvasElement & { __view?: SpeedChartView }>('.slot-chart canvas')?.__view

/** The open session with the reference lap appended to its columns (its clock too, for the time axis): the chart draws a pair of its own laps. */
let drawn: { x: CrossRef; s: Session; lap: Lap } | null = null
function withRef(x: CrossRef): { s: Session; lap: Lap } {
  if (drawn?.x === x) return drawn
  const c = cols(x.ref, x.adopted)!, p = x.primary, n = p.dist.length
  const join = (a: Float64Array, b: Float64Array): Float64Array => { const out = new Float64Array(a.length + b.length); out.set(a); out.set(b, a.length); return out }
  const view = Object.create(p, { dist: { value: join(p.dist, c.dist) }, speed: { value: join(p.speed, c.speed) },
    t: { value: join(p.t, c.elapsed.map((e) => e + x.adopted.startT)) } }) as Session
  drawn = { x, s: view, lap: { ...x.adopted, n: -1, label: `ref lap ${x.adopted.n}`, startIdx: n, endIdx: n + c.dist.length - 1 } }
  return drawn
}
/** Lap `n`'s Δ to the reference along its own distance, as the strip draws one. */
function curve(x: CrossRef, n: number): LapDelta | null {
  const lap = x.primary.laps.find((l) => l.n === n), c = lap && cols(x.primary, lap)
  if (!c || deltaToRef(x, n, 0) === null) return null
  const N = 400, dist = new Float64Array(N), deltaS = new Float64Array(N), g = { j: 0 }, total = c.dist[c.dist.length - 1]!
  for (let i = 0; i < N; i++) deltaS[i] = deltaToRef(x, n, interpAt((dist[i] = (i / (N - 1)) * total), c.dist, c.elapsed, g))!
  return { dist, deltaS, speed: new Float64Array(N), own: dist }
}

function overChart(c: SpeedChartView): () => void {
  const P = Object.getPrototypeOf(c) as SpeedChartView, v = c as unknown as Chart, was = P.setLaps as SetLaps
  let onRef: CrossRef | null = null
  c.setLaps = (a, b = null, compare = false) => {
    const own = v.session === s || v.session === drawn?.s
    if (own) v.session = s
    onRef = null
    c.other = null
    const x = own && !compare ? got?.x : undefined, d = x && a !== null ? curve(x, a) : null
    was.call(c, a, b, compare)
    if (!x || !d) return
    const w = withRef(x)
    v.session = w.s
    v.secondary = w.lap
    v.compare = true
    v.neutral = gapNeutral(x, a!)
    v.delta = d
    // its metre at the same place of this lap, from this one's first fix (SRV-100)
    const r = refCurves(x, a!), first = cols(x.primary, x.primary.laps.find((l) => l.n === a)!)!.dist[1]!, g = { j: 0 }
    c.other = r && ((m) => interpAt(m, r.dist, r.own, g) - first)
    onRef = x
    c.rebuild()
  }
  // The figure at the cursor: this Δ, not the pair's own (which knows only laps of one recording).
  v.deltaAtSample = (at, lap, i) => (onRef ? deltaToRefShown(onRef, lap.n, at.t[i]! - lap.startT) : (P as unknown as Chart).deltaAtSample!.call(c, at, lap, i))
  c.setMarker = (i) => {
    const was = v.compare
    if (onRef) v.compare = false
    P.setMarker.call(c, i)
    v.compare = was
  }
  return () => {
    for (const k of ['setLaps', 'setMarker'] as const) delete (c as Partial<SpeedChartView>)[k]
    delete v.deltaAtSample
    if (v.session === drawn?.s) v.session = s
  }
}

function overMap(m: TrackMapView): () => void {
  const P = Object.getPrototypeOf(m) as TrackMapView, v = m as unknown as Layered
  const ring = (): ReturnType<typeof refLine> => (got && v.session === s && pickedRef(store.get()) === null ? refLine(got.x) : null)
  m.setLaps = (a, b = null, ghost = false) => P.setLaps.call(m, a, ghost || !ring() ? b : null, ghost)
  m.rebuild = () => {
    P.rebuild.call(m)
    const r = v.layer && ring()
    if (!r) return
    const ctx = v.layer!.getContext('2d')!
    ctx.setTransform(v.size.dpr, 0, 0, v.size.dpr, 0, 0)
    ctx.globalCompositeOperation = 'destination-over' // under the laps
    ctx.strokeStyle = THEME.secondary
    ctx.lineWidth = 1.5
    ctx.setLineDash([5, 4])
    ctx.beginPath()
    r.x.forEach((x, i) => ctx.lineTo(...m.toPx(x, r.y[i]!)))
    ctx.stroke()
    ctx.globalCompositeOperation = 'source-over'
    ctx.setLineDash([])
    m.over.lose()   // the layer is another picture now: all of it is shown again
    m.setMarker(markerIdx())
  }
  m.setMarker = (i) => {
    P.setMarker.call(m, i)
    const g = on && got && tB !== null ? refGhost(got.x, bN, tB) : null, ctx = g && v.canvas.getContext('2d')
    v.canvas.dataset.ghost = g ? g.map((q) => q.toFixed(3)).join(' ') : ''
    if (!g || !ctx) return
    m.over.lose()   // its ring is drawn over the marker's own
    ctx.setTransform(v.size.dpr, 0, 0, v.size.dpr, 0, 0)
    const [x, y] = m.toPx(g[0], g[1])
    for (const [w, colour] of [[4, 'rgba(8, 10, 12, 0.7)'], [2, THEME.secondary]] as const) {
      ctx.beginPath()
      ctx.arc(x, y, 7, 0, Math.PI * 2)
      ctx.lineWidth = w
      ctx.strokeStyle = colour
      ctx.stroke()
    }
  }
  return () => {
    for (const k of ['setLaps', 'rebuild', 'setMarker'] as const) delete (m as Partial<TrackMapView>)[k]
    delete v.canvas.dataset.ghost
  }
}

/** Both views again, as Views.tsx asks them. */
function redraw(): void {
  const st = store.get(), n = st.selectedLapN, r = refLapOf(st), b = n !== null && r !== null && r !== n ? r : null, picked = pickedRef(st) !== null
  const c = chart()
  c?.setLaps(n, b, picked)
  if (c) (c as unknown as { canvas: HTMLCanvasElement }).canvas.setAttribute('aria-label', c.describe())
  mapSectors.current?.setLaps(n, b, picked)
}

// ---- the comparison --------------------------------------------------------------------------------------------------
function pane(g: Got): CrossPane {
  const { x } = g, n = bN
  return {
    ref: x.ref, files: g.files!, fps: g.fps, bN: n,
    settle: (a, t) => refElapsedAtPlace(x, a, n, t),
    dA: (a, t) => deltaToRefShown(x, a, t),
    dB: (a, t) => refDeltaShown(x, a, n, t),
    flagA: (a) => gapNeutral(x, a),
    flagB: (a) => gapNeutral(x, a, n),
    seam: (a) => seamCaption(x, a, n),
    caption: paneBCaption(x, n),
    choices: x.lapChoices.map((k) => ({ n: k, label: refChoiceLabel(x, k) })),
    pick(k) {
      if (!on || got !== g || !x.lapChoices.includes(k)) return
      bN = k
      tB = null
      publish()
      setPane?.(pane(g))
    },
    shown(t) { tB = t; mapSectors.current?.setMarker(markerIdx()) },
  }
}

function leave(): void {
  if (!on) return
  on = false
  tB = null
  setPane?.(null)
  if (store.get().cross) store.set({ cross: false })
  publish()
  redraw()
  tick()
}

/** The reference's own files, asked for inside the press; null when they are not to be had (the line says why). */
async function picture(g: Got): Promise<ChapterFile[] | null> {
  if (g.files) return g.files
  const first = g.chapters[0]?.name ?? 'the file'
  if (!g.rec || lost || (!hasHandles(g.rec) && !(await ownFilm(g.rec.chapters).catch(() => null)))) {
    say(`Choose ${first} again to play it — this browser keeps no link to it.`)
    choose('picture')
    return null
  }
  try {
    const files = await reacquire(g.rec)
    if (fits(files, g.chapters)) return (g.files = bind(files, g.x.ref))
    say(`${first} has changed since it was read, so it can't be played beside this one. Press Compare again to choose it.`)
  } catch {
    say(`Can't read ${first}. Press Compare again to choose it.`)
  }
  lost = true
  return null
}
const fits = (files: ChapterFile[], want: ChapterRef[]): boolean =>
  files.length === want.length && files.every((f, i) => f.name === want[i]!.name && f.file.size === want[i]!.size && f.file.lastModified === want[i]!.lastModified)

/** WEB-285: a recording of another logger has a file, and no film in it. */
const filmed = (g: Got): boolean => !filmless(g.x.ref) && !!s && !filmless(s)
async function enter(): Promise<void> {
  const g = got, at = s
  if (!g || !at || on) return
  if (!filmed(g)) return say('One of the two has no video. The chart and the map compare them.')
  say('')
  const files = await picture(g)
  if (!files || got !== g || s !== at) return
  const st = store.get(), laps = at.laps, a = laps.find((l) => l.n === st.selectedLapN && l.valid) ?? laps.find((l) => l.n === at.summary.fastestN) ?? laps.find((l) => l.valid)
  if (!a) return say(UNAVAILABLE)
  if (!covers(at, a) || !covers(g.x.ref, g.x.adopted)) return say('The video of one of the two does not have that lap. The chart and the map compare them.')
  on = prefer = true
  bN = g.x.adopted.n // it opens on the lap every Δ is against
  tB = null
  store.set({ selectedLapN: a.n, refLapN: null, cross: true })
  publish() // after: `on` without `cross` in the store is a comparison that was left
  setPane?.(pane(g))
  redraw()
  document.querySelector('.slot-video')?.scrollIntoView({ block: 'nearest' })
  tick()
}

function clear(): void {
  leave()
  got = null
  prefer = lost = false
  publish()
  redraw() // with `drawn` still there: by it the chart knows its session for this one's, and takes the plain one back (WEB-175)
  drawn = null
  say('')
}

// ---- loading one -----------------------------------------------------------------------------------------------------
type Read = { session: Session; files: ChapterFile[]; fps: number }

/** A recording read by a scan worker of its own, with the start line it was left with, if this browser knows one. */
function read(files: ChapterFile[], my: number): Promise<Read | string> {
  return new Promise((ok) => {
    const w = new Worker(scanWorkerUrl, { type: 'module' }), post = (r: ScanRequest): void => w.postMessage(r)
    let out: Read | null = null
    const end = (r: Read | string): void => { w.terminate(); ok(r) }
    const settle = async (): Promise<void> => {
      const { session, files: chapters } = out!, kept = await storedSectors(session, chapters, true).catch(() => null)
      if (!kept?.start || !session.laps.length) return end(out!)
      const [x1, y1, x2, y2, confirmed] = kept.start
      post({ files: [], coreUrl: coreUrl(), sectors: { seq: 1, key: session.key, raw: session.raw, kept: { imu: session.kept, g: session.g, thetaB: session.thetaB, lagS: session.gpsLagS ?? 0 },
        start: [x1, y1, x2, y2], confirmed: !!confirmed, retime: true, lines: [] } })
    }
    w.onerror = () => end('Something went wrong reading it.')
    w.onmessage = ({ data: m }: MessageEvent<ScanWorkerMessage | SectorsWorkerMessage>) => {
      if (my !== token) return end('')
      if (m.type === 'progress') say(`Loading reference… ${Math.round((100 * m.done) / Math.max(m.total, 1))}%`)
      else if (m.type === 'error') end(m.line)
      else if (m.type === 'session') {
        out = { session: m.session, files: m.chapters.map((k) => files[k]!), fps: m.video[0]?.fps ?? 0 }
        if (!m.more) void settle()
      } else if (m.type === 'late') { Object.assign(out!.session, m.patch); void settle() }
      else if (m.type === 'sectors') { if ('cut' in m && m.cut) Object.assign(out!.session, m.cut); end(out!) }
    }
    post({ files: files.map(({ file, name, dir }) => ({ file, name, dir })), coreUrl: coreUrl() })
  })
}

/** Loads one through `get` and lays it over the open recording, or says why it can't be. A later pick drops an earlier one's
 *  answer without a word, another recording opened meanwhile with one. */
async function load(get: (my: number) => Promise<{ session: Session; chapters: ChapterRef[]; files: ChapterFile[] | null; rec: SessionRecord | null; fps: number } | string>): Promise<void> {
  const my = ++token, at = s
  if (!at) return
  say('Loading reference…')
  const r = await get(my).catch((e: unknown) => { console.warn('[reference]', e); return "Can't read that recording." })
  if (my !== token) return
  if (s !== at) return say(OVERTAKEN)
  if (typeof r === 'string') return say(r && `Reference not loaded — ${r} ${keeping()}`)
  const ids = refsOf(mine)
  const got1 = crossRef(at, r.session, { sameFiles: sharesChapters(ids, r.chapters), keptLabel: got?.x.label ?? null, fileLabel: r.rec ? nameOf(r.rec) : r.session.name })
  if (!got1.ok) return say(`Reference not loaded — ${got1.reason}`)
  leave()
  got = { x: got1.cross, chapters: r.chapters, files: r.files, rec: r.rec, fps: r.fps }
  lost = false
  publish()
  redraw()
  say('')
}

const fromFiles = (files: ChapterFile[]): Promise<void> => load(async (my) => {
  const r = await read(files, my)
  return typeof r === 'string' ? r : { ...r, chapters: refsOf(r.files), rec: null }
})

function use(rec: SessionRecord): void | Promise<void> {
  const first = rec.chapters[0]?.name ?? 'the file'
  if (!rec.cached && !hasHandles(rec)) {
    say(`Choose ${first} again to load it — this browser keeps no link to it.`)
    return choose('load')
  }
  return load(async (my) => {
    const kept = rec.cached ? await loadCached(rec.id) : undefined
    if (kept) return { session: kept.session, chapters: rec.chapters, files: null, rec, fps: kept.video?.[0]?.fps ?? 0 }
    if (!hasHandles(rec)) return `its laps are no longer kept here: choose ${first} with Load reference recording….`
    let files: ChapterFile[]
    try { files = await reacquire(rec) } catch { return `can't read ${first}: choose it with Load reference recording….` }
    const r = await read(files, my)
    return typeof r === 'string' ? r : { ...r, chapters: refsOf(r.files), rec }
  })
}

/** WEB-210: the debrief's "Compare with your previous best": this recording's fastest lap beside that one's. Answers why not, '' when it plays
 *  or when the file was asked for. */
export async function compareWith(rec: SessionRecord): Promise<string> {
  for (let k = 0; !s && k < 30; k++) await new Promise((ok) => setTimeout(ok, 100)) // not attached yet: the page is just up
  const at = s
  if (!at) return UNAVAILABLE
  pick = null
  if (got?.rec?.id !== rec.id) await use(rec)
  if (s !== at) return ''
  if (got?.rec?.id !== rec.id) return pick ? '' : said
  store.set({ selectedLapN: at.summary.fastestN, refLapN: null })
  await enter()
  return on || pick ? '' : said
}

let input: HTMLInputElement | null = null
function choose(what: 'load' | 'picture'): void {
  pick = what
  input?.click()
}
function chosen(): void {
  const files = [...(input?.files ?? [])].map((file) => ({ file, name: file.name })), what = pick
  if (input) input.value = ''
  if (!files.length) return
  if (what === 'load') return void fromFiles(files)
  if (!got) return
  const want = got.chapters, found = want.map((c) => files.find((f) => fits([f], [c]))).filter((f) => !!f)
  if (found.length < want.length) return say(`That is not the recording the reference was read from: it is ${want.map((c) => c.name).join(', ')}.`)
  got.files = bind(found, got.x.ref)
  void enter()
}

// ---- the panel -------------------------------------------------------------------------------------------------------
const dateOf = (r: SessionRecord): string => new Date(r.wall || r.date).toLocaleDateString(LANG, { day: 'numeric', month: 'short', year: 'numeric' })

function Rows({ list }: { list: SessionRecord[] }) {
  const [all, setAll] = useState(false)
  const open = s!, ids = mine.map(({ name, file }) => ({ name, size: file.size, lastModified: file.lastModified }))
  const me = { track: open.track.name, lapCount: open.laps.filter((l) => l.valid).length, way: lapRotation(open) }
  const rows = list.map((rec) => ({ rec, no: rowRefusal({ track: rec.track, lapCount: rec.lapCount, same: sharesChapters(ids, rec.chapters), missing: false }, me) }))
    .sort((a, b) => Number(!!a.no) - Number(!!b.no)) // those that may be used first, each half newest first
  return (
    <>
      <ul class="ref-rows" aria-label="Recordings kept in this browser">
        {rows.slice(0, all ? undefined : ROWS).map(({ rec, no }) => (
          <li key={rec.id}>
            <span class="ref-name">{nameOf(rec)}<br /><small>{trackAt(rec) ?? 'My track'} · {dateOf(rec)}{rec.fastestS !== null ? ` · best lap ${lapTime(rec.fastestS)}` : ''}</small></span>
            {no ? <span class="ref-no">Not available: {no}</span>
              : <button type="button" title="Use as reference for the open session" aria-label={`Use ${nameOf(rec)} as reference for the open session`} onClick={() => use(rec)} class="act">Use</button>}
          </li>
        ))}
      </ul>
      {!all && rows.length > ROWS ? <button type="button" onClick={() => setAll(true)}>All {rows.length} recordings</button> : null}
    </>
  )
}

/** Under Compare ▸ My recordings (ComparePicker.tsx). */
export function RefPanel() {
  const [, set] = useState(0)
  const [list, setList] = useState<SessionRecord[] | null>(null)
  useEffect(() => { tick = () => set((v) => v + 1); void listSessions().then(setList); return () => void (tick = () => {}) }, [])
  const x = got?.x
  if (!s) return <p class="where-cause">One moment: the player is still loading.</p>
  return (
    <div class="ref-panel">
      <p role="status" class="ref-said">{said}</p>
      {x ? (
        <>
          <p><span class={x.geometric ? 'ref-chip warn' : 'ref-chip'} title={x.geometric ? UNVERIFIED_TIP : undefined}>{refChip(x)}</span></p>
          {refLine(x) ? null : <p class="where-cause">Its racing line is not drawn: it doesn't match this lap's shape and size closely enough to place honestly.</p>}
          <div class="ref-acts">
            {!filmed(got!) ? null : <button type="button" class="act" aria-pressed={on} title={`${COMPARE_TIP} (C)`} onClick={() => (on ? leave() : void enter())}>{on ? 'Stop the two videos' : 'Compare the two videos'}</button>}
            <button type="button" class="act" title={CLEAR_TIP} onClick={clear}>Remove</button>
          </div>
        </>
      ) : null}
      {list?.length ? <Rows list={list} /> : null}
      <div class="ref-acts"><button type="button" class="act" title={LOAD_TIP} onClick={() => choose('load')}>Choose a file…</button></div>
    </div>
  )
}

function onKey(e: KeyboardEvent): void {
  const t = e.target as HTMLElement | null
  if (e.key.toLowerCase() !== 'c' || e.metaKey || e.ctrlKey || e.altKey || t?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName ?? '') || t?.closest?.('dialog')) return
  if (on) leave()
  else if (prefer && got?.files && pickedRef(store.get()) === null) void enter()
  else return
  e.preventDefault()
}

const lineKey = (x: Session): string => `${x.track.line} ${JSON.stringify(x.sectorLines ?? [])}`

/** The panel on the session that is up; `pane` is told what pane B is to show. Returns what takes it all off. */
export function attach(session: Session, files: ChapterFile[], paneTo: (p: CrossPane | null) => void): () => void {
  if (!session.t.length) return () => {}
  s = session
  mine = files
  setPane = paneTo
  lines = lineKey(session)
  input = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: '.mp4,.MP4,video/mp4,.vbo,.csv,.gpx', hidden: true, onchange: chosen })
  input.setAttribute('aria-label', 'The reference recording')
  document.body.append(input)
  tick()
  const c = chart(), m = mapSectors.current, off = [c && overChart(c), m && overMap(m)]
  const unsub = store.subscribe((st) => {
    if (st.session !== session) return
    const now = lineKey(session)
    if (now !== lines) { lines = now; leave() } // the pair goes before its laps do
    if (got && got.x.primary === session && laps !== session.laps) {
      laps = session.laps
      const r = crossRef(session, got.x.ref, { held: true, fileLabel: got.x.label })
      if (r.ok) { got.x = r.cross; publish() }
    }
    if (on && (!st.cross || st.refLapN != null)) { prefer = st.refLapN == null && prefer; leave() }
    else if (st.refLapN != null) prefer = false
  })
  let laps = session.laps
  addEventListener('keydown', onKey, true)
  return () => {
    if (said.startsWith('Loading reference')) said = OVERTAKEN
    else said = ''
    token++
    unsub()
    removeEventListener('keydown', onKey, true)
    on = prefer = lost = false
    tB = null
    got = null
    if (store.get().reference) publish()
    paneTo(null)
    if (store.get().cross) store.set({ cross: false })
    for (const f of off) f?.()
    drawn = null
    input?.remove()
    s = setPane = input = null
  }
}
