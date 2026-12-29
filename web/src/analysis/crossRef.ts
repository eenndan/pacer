// Compare with a lap of ANOTHER recording (WEB-155): the DOM-free core, over two Sessions. The port of
// the desktop's Session.set_reference_session and its reference half (studio/session.py), of
// studio/cross_reference.py + reference.py's loop fit + track_match.py, and of CompareController's
// cross branch. Lap numbers are 1-based; a lap's time is SECONDS INTO THE LAP, never either recording's
// clock (the two share none), so a caller adds Lap.startT / startMediaT itself.
//
// WHICH LAPS. The reference is the other recording's best lap (the "adopted" one): every Δ curve and
// pane A's Δ are against it. Pane B may show another of its laps (`lapChoices`); pane B's own Δ, its
// ghost and its picture then follow that lap, pane A's do not (`paneBCaption` says so).
//
// SAME PLACE. Lap A → this recording's best lap (Lap.warpToBest) → the adopted lap (`toRef`, the corner
// alignment against the reference's trace, moved here by the loop fit) → the shown lap (its own
// recording's warpToBest). With no real warp on the way: the equal fraction of the two laps.
//
// THE FIT is a similarity (it may resize), so it is drawn only when it is near enough AND the right size
// (`drawable`). Refused: no ghost and no line; the Δ and the settle still work, by fraction.

import type { Lap, Session } from '../contracts'
import { bestLap, type Cols, cols, isReal, type Warp, warpToBest } from './compare'
import { type CrossPlace, placeAt } from './crossPlace'
import { type Alignment, type CornerStat, lapAlignment, lapCornerStats, type Trace } from './corners'
import { DELTA_S_GRID } from './delta'
import { printedMs, pyFixed } from './ideal'
import { interp, interpAt } from './lag'
import { LAP_DIST_BAND_HI, LAP_DIST_BAND_LO } from './laps'

/** _signal.fmt_time, np.median and Python's round: their own copies (as lapCorners' and report's), or boot.js would carry one and name the others' chunks. */
const pyRound = (v: number): number => { const r = Math.round(v); return Math.abs(v % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r }
function fmtTime(sec: number): string {
  if (!Number.isFinite(sec)) return '—'
  const m = Math.floor(sec / 60), text = pyFixed(sec - 60 * m, 3).padStart(6, '0')
  return text[0] === '6' ? `${m + 1}:00.000` : `${m}:${text}`
}
const median = (v: ArrayLike<number>): number => {
  const a = Float64Array.from(v).sort(), h = a.length >> 1
  return !a.length ? NaN : a.length % 2 ? a[h]! : (a[h - 1]! + a[h]!) / 2
}

// --- the words ---------------------------------------------------------------------------------
export const KEEPING_LOCAL_BEST = 'keeping the local best lap'
export const NO_GPS_NO_REFERENCE = 'This recording has no GPS, so there is nothing to compare a reference with.'
export const REF_NO_GPS = `that recording has no GPS, so it can't be a reference; ${KEEPING_LOCAL_BEST}`
/** app.py's chip beside a reference matched by place, and its hover. */
export const UNVERIFIED = ' · matched by location — unverified'
export const UNVERIFIED_TIP = 'This reference was matched to your session by GPS location, not a confirmed track name. '
  + 'The overlay is valid, but set BOTH recordings\' start/finish lines for exact Δ alignment.'
const WAY: Record<number, string> = { 1: 'anticlockwise', [-1]: 'clockwise' }

const last = (a: Float64Array): number => a[a.length - 1]!
const lapOf = (s: Session, n: number): Lap | null => s.laps.find((l) => l.n === n) ?? null
/** One value of np.interp. */
const at = (x: number, xp: Float64Array, fp: Float64Array): number => interpAt(x, xp, fp, { j: 0 })

/** Python's f"{x:.2g}" for x > 0. */
function g2(x: number): string {
  const p = x.toPrecision(2)
  return p.includes('e') ? p.replace(/\.?0*e([+-])(\d)$/, 'e$10$2').replace(/\.?0*e/, 'e') : p.includes('.') ? p.replace(/\.?0+$/, '') : p
}

/** _signal.printed_gap_ms, in seconds: the difference of two PRINTED lap times. */
const printedGapS = (a: number, b: number): number => (printedMs(a) - printedMs(b)) / 1000

// --- what a recording is -----------------------------------------------------------------------
/** The first kept fix's wall clock, epoch ms; 0: none. The late message carries it; until then the
 *  first stamped raw fix, which is the kept one but for a rejected lead-in. */
function wallMs(s: Session): number {
  const w = s.stats?.report?.wall
  if (w !== undefined) return w
  const ms = (s.raw as { gpsMs?: Float64Array }).gpsMs
  return ms?.find((v) => v > 0) ?? 0
}

/** Session.reference_name: "2026-11-15 16:00 · best lap 0:46.808" (local time), else null: no date. */
export function referenceName(s: Session): string | null {
  const ms = Math.trunc(wallMs(s))
  if (!(ms > 0)) return null
  const d = new Date(ms), p2 = (v: number) => String(v).padStart(2, '0')
  const when = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`
  const best = bestLap(s)
  return best ? `${when} · best lap ${fmtTime(best.timeS)}` : when
}

/** Session._shares_recording_identity_with: the same footage by its content (a copy under another
 *  name): first stamp, length and fix count. Without a wall clock the desktop cannot say; here the
 *  same fixes, every one, are the same footage (the web has no file paths to fall back on). */
export function sameFootage(a: Session, b: Session): boolean {
  if (a === b) return true
  const n = a.t.length
  if (!n || n !== b.t.length) return false
  const wa = Math.trunc(wallMs(a)), wb = Math.trunc(wallMs(b))
  if (wa !== wb || Math.abs((last(a.t) - a.t[0]!) - (last(b.t) - b.t[0]!)) >= 5e-4) return false
  return wa > 0 || a.x.every((v, i) => v === b.x[i] && a.y[i] === b.y[i])
}

interface FileId { name: string; size: number; lastModified: number }
/** Session._shares_footage_with, over the two recordings' stored chapters: any file in common. */
export function sharesChapters(a: readonly FileId[], b: readonly FileId[]): boolean {
  return a.some((p) => b.some((q) => p.name === q.name && p.size === q.size && p.lastModified === q.lastModified))
}

/** focus.lap_rotation: +1 anticlockwise, −1 clockwise, 0 unknown (no corners, a figure of eight). */
export function lapRotation(s: Session): -1 | 0 | 1 {
  let net = 0
  for (const c of s.corners?.list ?? []) net += c.direction === 'left' ? c.turnDeg : -c.turnDeg
  return Math.abs(net) < 180 ? 0 : net > 0 ? 1 : -1
}

const RAD = Math.PI / 180
/** track_match.haversine_m */
function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const a = Math.sin((lat2 - lat1) * RAD / 2) ** 2
    + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin((lon2 - lon1) * RAD / 2) ** 2
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(a)))
}

/** Session.track_location as [centre lat, centre lon, bbox diagonal m]. A Session keeps the cleaned trace
 *  in local metres and only the RAW fixes in degrees, a rejected teleport among them; so the origin (the
 *  cleaned bbox's centre) is read back off 101 samples, each paired with the raw fix at its media
 *  time, and the median taken: within metres, for a test in hundreds. Null: no place to read. */
export function trackPlace(s: Session): [number, number, number] | null {
  const { lat, lon, mediaT } = s.raw, n = s.x.length
  if (!n || !lat.length) return null
  const los: number[] = [], las: number[] = []
  let j = 0
  for (let k = 0; k <= 100; k++) {
    const i = Math.round(k * (n - 1) / 100), t = s.mediaT[i]!
    while (j + 1 < mediaT.length && !(mediaT[j + 1]! > t)) j++
    const la = lat[j]!, lo = lon[j]!
    if (!Number.isFinite(la) || !Number.isFinite(lo)) continue
    // The core's local axes at the origin (geometry.cpp): metres per radian east and north.
    const c = Math.cos(la * RAD), north = Math.hypot(6_378_137 * Math.sin(la * RAD), 6_356_752.3 * c)
    las.push(la - s.y[i]! / north / RAD)
    los.push(lo - s.x[i]! / (6_378_137 * c) / RAD)
  }
  if (!las.length) return null
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (let i = 0; i < n; i++) {
    const x = s.x[i]!, y = s.y[i]!
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
  }
  return [median(las), median(los), Math.hypot(x1 - x0, y1 - y0)]
}

const MATCH_RADIUS_M = 750, SIZE_RATIO_MAX = 2
/** track_match.match */
function samePlace(a: [number, number, number], b: [number, number, number]): boolean {
  const lo = Math.min(a[2], b[2]), hi = Math.max(a[2], b[2])
  return haversineM(a[0], a[1], b[0], b[1]) <= MATCH_RADIUS_M && lo > 0 && hi / lo <= SIZE_RATIO_MAX
}

// --- may it --------------------------------------------------------------------------------------
export interface AdmitOptions {
  /** The caller knows the two share a file (`sharesChapters` over the stored records). */
  sameFiles?: boolean
  /** A reference already loaded: its label, which a refusal then says it keeps. */
  keptLabel?: string | null
  /** The other recording's own name, for one with no date. */
  fileLabel?: string
  /** It is this session's reference already, and only the lines moved: the guards were passed when it was loaded
   *  (the desktop asks nothing again after a timing edit). */
  held?: boolean
}
export type Admission = { ok: true; geometric: boolean } | { ok: false; reason: string }

/** Session._median_valid_lap_distance */
function medianLapM(s: Session): number | null {
  const d = s.laps.filter((l) => l.valid && Number.isFinite(l.distanceM) && l.distanceM > 0).map((l) => l.distanceM)
  return d.length ? median(d) : null
}
const inBand = (med: number | null, m: number): boolean =>
  med === null || !Number.isFinite(m) || m <= 0 || (LAP_DIST_BAND_LO * med <= m && m <= LAP_DIST_BAND_HI * med)

/** Session.set_reference_session's guards, in its order and words. Provisional timing refuses nothing. */
export function admitReference(primary: Session, ref: Session, o: AdmitOptions = {}): Admission {
  if (!primary.t.length) return { ok: false, reason: NO_GPS_NO_REFERENCE }
  const no = (reason: string): Admission => {
    if (!o.keptLabel) return { ok: false, reason }
    const kept = `eeping the loaded reference (${o.keptLabel})`
    return { ok: false, reason: reason.replaceAll('keeping the local best lap', `k${kept}`).replaceAll('Keeping the local best lap', `K${kept}`) }
  }
  if (o.sameFiles || sameFootage(primary, ref)) {
    return no("that is the recording you already have open — a lap can't be a reference for itself. "
      + `Pick a different recording of the same track; ${KEEPING_LOCAL_BEST}.`)
  }
  if (!ref.t.length) return no(REF_NO_GPS)
  const at = (s: Session): string | null => s.track.name ?? s.track.unpassed ?? null, mine = at(primary), theirs = at(ref)   // the place is known where its line was never crossed, too
  const geometric = mine === null || theirs === null
  if (!geometric && mine !== theirs) {
    return no(`reference is a different track (${theirs}) than this session (${mine}); ${KEEPING_LOCAL_BEST}`)
  }
  if (geometric) {
    const a = trackPlace(primary), b = trackPlace(ref)
    const unlike = (why: string) => no(`these don't look like the same track (${why}); ${KEEPING_LOCAL_BEST}`)
    if (!a || !b) return unlike("could not read the reference's GPS location")
    if (!samePlace(a, b)) return unlike('different location')
  }
  const best = bestLap(ref)
  if (!best) return no(`reference recording has no valid laps; ${KEEPING_LOCAL_BEST}`)
  const rc = cols(ref, best)
  if (!rc || !(last(rc.dist) > 0)) return no(`reference best lap is degenerate; ${KEEPING_LOCAL_BEST}`)
  const wa = lapRotation(primary), wb = lapRotation(ref)
  if (wa && wb && wa !== wb) {
    return no(`that recording was driven the other way round (${WAY[wb]}; this session runs ${WAY[wa]}), `
      + `so its corners don't line up with this session's; ${KEEPING_LOCAL_BEST}`)
  }
  const med = medianLapM(primary), total = last(rc.dist)
  if (!inBand(med, total)) {
    return no(`reference lap isn't comparable with this session's laps: counted laps here run ~${pyFixed(med!, 0)} m; `
      + `the reference lap runs ~${pyFixed(total, 0)} m (${g2(total / med!)}x). Keeping the local best lap — open THAT `
      + 'recording, drag its start/finish line onto the track, then load it as a reference again.')
  }
  return { ok: true, geometric }
}

/** What a stored recording's row knows before it is read. `way`: `lapRotation`, 0 when not stored. */
export interface RowFacts { track: string | null; lapCount: number; way?: number }
/** library.reference_refusal: why a row can't be offered, in the Library's short words; null: offer it.
 *  `same`: it is the open recording; `missing`: a chapter of it is gone. */
export function rowRefusal(row: RowFacts & { same: boolean; missing: boolean }, open: RowFacts | null): string | null {
  if (!open) return 'open a session first'
  if (row.same) return 'this is the recording you already have open'
  if (row.missing) return 'footage not found'
  if (row.track && open.track && row.track !== open.track) return `a different track (${row.track})`
  if (!row.lapCount) return 'no valid laps'
  // An unnamed track is never refused here for its way round: only the loader can tell a reversed one from another place.
  if (row.track && row.track === open.track && row.way && open.way && row.way !== open.way) {
    return `driven the other way round (${WAY[row.way]}; the open session runs ${WAY[open.way]})`
  }
  return null
}

// --- the loop fit (studio/reference.py fit_loop_to_loop) -------------------------------------------
interface Sim { scale: number; r: [number, number, number, number]; tx: number; ty: number }
interface Pts { x: Float64Array; y: Float64Array }
export interface LoopFit extends Sim { rms: number; ring: Pts }

const N_FIT = 512, N_OUT = 600, ICP_ITERS = 8

/** reference._similarity_fit (Umeyama, a reflection allowed) of src[idx(i)] onto dst[i]. The SVD of a
 *  2×2 in closed form: R = U·Vᵀ is its orthogonal polar factor, a turn or a flip by its determinant. */
function similarity(src: Pts, dst: Pts, idx: (i: number) => number): Sim {
  const n = dst.x.length
  let sx = 0, sy = 0, dx = 0, dy = 0
  for (let i = 0; i < n; i++) { const k = idx(i); sx += src.x[k]!; sy += src.y[k]!; dx += dst.x[i]!; dy += dst.y[i]! }
  sx /= n; sy /= n; dx /= n; dy /= n
  let a = 0, b = 0, c = 0, d = 0, v = 0
  for (let i = 0; i < n; i++) {
    const k = idx(i), px = src.x[k]! - sx, py = src.y[k]! - sy, qx = dst.x[i]! - dx, qy = dst.y[i]! - dy
    a += qx * px; b += qx * py; c += qy * px; d += qy * py; v += px * px + py * py
  }
  const turn = Math.hypot(a + d, c - b), flip = Math.hypot(a - d, c + b)
  const r: Sim['r'] = turn >= flip
    ? turn > 0 ? [(a + d) / turn, (b - c) / turn, (c - b) / turn, (a + d) / turn] : [1, 0, 0, 1]
    : [(a - d) / flip, (c + b) / flip, (c + b) / flip, (d - a) / flip]
  const scale = v > 0 ? Math.max(turn, flip) / v : 1
  return { scale, r, tx: dx - scale * (r[0] * sx + r[1] * sy), ty: dy - scale * (r[2] * sx + r[3] * sy) }
}

function apply(m: Sim, p: Pts): Pts {
  const n = p.x.length, x = new Float64Array(n), y = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    x[i] = m.scale * (m.r[0] * p.x[i]! + m.r[1] * p.y[i]!) + m.tx
    y[i] = m.scale * (m.r[2] * p.x[i]! + m.r[3] * p.y[i]!) + m.ty
  }
  return { x, y }
}

const closed = (p: Pts): Pts => ({ x: Float64Array.of(...p.x, p.x[0]!), y: Float64Array.of(...p.y, p.y[0]!) })

/** reference._resample_closed */
function resample(p: Pts, n: number): Pts {
  const m = p.x.length - 1
  const q = Math.hypot(p.x[m]! - p.x[0]!, p.y[m]! - p.y[0]!) > 1e-12 ? closed(p) : p
  const d = new Float64Array(q.x.length)
  for (let i = 1; i < d.length; i++) d[i] = d[i - 1]! + Math.hypot(q.x[i]! - q.x[i - 1]!, q.y[i]! - q.y[i - 1]!)
  const step = last(d) / n, s = new Float64Array(n)
  for (let i = 0; i < n; i++) s[i] = i * step
  return { x: interp(s, d, q.x), y: interp(s, d, q.y) }
}

/** The RMS distance of `pts` to the closed polyline through `ring`. */
function rmsTo(pts: Pts, ring: Pts): number {
  const n = pts.x.length, m = ring.x.length
  let sum = 0
  for (let i = 0; i < n; i++) {
    const px = pts.x[i]!, py = pts.y[i]!
    let best = Infinity
    for (let j = 0; j < m; j++) {
      const k = j + 1 < m ? j + 1 : 0
      const ax = ring.x[j]!, ay = ring.y[j]!, bx = ring.x[k]! - ax, by = ring.y[k]! - ay
      const u = Math.min(Math.max(((px - ax) * bx + (py - ay) * by) / Math.max(bx * bx + by * by, 1e-12), 0), 1)
      const ex = px - ax - u * bx, ey = py - ay - u * by, e = ex * ex + ey * ey
      if (e < best) best = e
    }
    sum += best
  }
  return Math.sqrt(sum / n)
}

/** reference.fit_loop_to_loop: every cyclic offset both ways round, then a nearest-point polish that is
 *  kept only where the lap-to-line RMS falls. Tens of ms: once per lap, never per frame. */
export function fitLoop(ref: Pts, loop: Pts): LoopFit {
  const rn = resample(ref, N_FIT), ln = resample(loop, N_FIT)
  // The desktop fits every offset and keeps the least residual. That residual is var(loop) − (Σs)²/var(ref) / n²,
  // and only Σs, the singular values' sum, moves with the offset: the largest one is the same choice, in a
  // quarter of the time.
  const mid = (a: Float64Array) => { const m = a.reduce((t, v) => t + v, 0) / N_FIT; return a.map((v) => v - m) }
  const rx = mid(rn.x), ry = mid(rn.y), lx = mid(ln.x), ly = mid(ln.y)
  const index = (k: number, back: boolean) => (i: number) => { const q = (i + k) % N_FIT; return back ? N_FIT - 1 - q : q }
  let won = index(0, false), most = -1
  for (const back of [false, true]) {
    for (let k = 0; k < N_FIT; k++) {
      let a = 0, b = 0, c = 0, d = 0
      for (let i = 0, q = back ? N_FIT - 1 - k : k; i < N_FIT; i++) {
        const px = rx[q]!, py = ry[q]!, qx = lx[i]!, qy = ly[i]!
        a += qx * px; b += qx * py; c += qy * px; d += qy * py
        q = back ? (q ? q - 1 : N_FIT - 1) : q + 1 < N_FIT ? q + 1 : 0
      }
      const sum = Math.max(Math.hypot(a + d, c - b), Math.hypot(a - d, c + b))
      if (sum > most) { most = sum; won = index(k, back) }
    }
  }
  const first = similarity(rn, ln, won)
  const out = resample(ref, N_OUT), dense = resample(loop, Math.max(4 * N_FIT, 2048))
  let ring = apply(first, out)
  let best: LoopFit = { ...first, rms: rmsTo(loop, ring), ring }
  const nx = new Float64Array(N_OUT), ny = new Float64Array(N_OUT)
  for (let it = 0; it < ICP_ITERS; it++) {
    for (let i = 0; i < N_OUT; i++) {
      let d = Infinity, at = 0
      for (let j = 0; j < dense.x.length; j++) {
        const e = (ring.x[i]! - dense.x[j]!) ** 2 + (ring.y[i]! - dense.y[j]!) ** 2
        if (e < d) { d = e; at = j }
      }
      nx[i] = dense.x[at]!; ny[i] = dense.y[at]!
    }
    const m = similarity(out, { x: nx, y: ny }, (i) => i)
    ring = apply(m, out)
    const rms = rmsTo(loop, ring)
    if (rms < best.rms) best = { ...m, rms, ring }
  }
  return { ...best, ring: closed(best.ring) }
}

const FIT_RMS_M = 12, FIT_SCALE = LAP_DIST_BAND_HI
/** cross_reference.fit_is_drawable: near enough and the right size. */
export const drawable = (f: { rms: number; scale: number }): boolean =>
  Number.isFinite(f.rms) && Number.isFinite(f.scale) && f.scale > 0 && f.rms <= FIT_RMS_M && 1 / FIT_SCALE <= f.scale && f.scale <= FIT_SCALE

/** A lap's points in its own recording's local metres: the start crossing, its fixes, the finish
 *  crossing (Session.lap_trace_xy), each crossing the core's blend of the fixes either side of it. */
export function lapTrace(s: Session, lap: Lap): Trace | null {
  const c = cols(s, lap)
  if (!c) return null
  const n = c.dist.length, a = lap.startIdx, b = lap.endIdx
  const x = new Float64Array(n), y = new Float64Array(n)
  const cross = (k: number, i: number, t: number) => {
    const j = Math.min(i, s.t.length - 1), h = Math.max(j - 1, 0)
    const r = j > h ? (t - s.t[h]!) / (s.t[j]! - s.t[h]!) : 1
    x[k] = s.x[h]! * (1 - r) + s.x[j]! * r
    y[k] = s.y[h]! * (1 - r) + s.y[j]! * r
  }
  cross(0, a, lap.startT)
  for (let i = 0; i < n - 2; i++) { x[1 + i] = s.x[a + i]!; y[1 + i] = s.y[a + i]! }
  cross(n - 1, b, lap.endT)
  return { x, y, d: c.dist }
}

// --- the pair of recordings ------------------------------------------------------------------------
export interface CrossRef {
  readonly primary: Session
  readonly ref: Session
  /** The reference lap: the other recording's best. */
  readonly adopted: Lap
  /** Matched by place, not by name: say `UNVERIFIED`. */
  readonly geometric: boolean
  readonly label: string
  /** The other recording's laps pane B may show (their n), the adopted one among them. */
  readonly lapChoices: readonly number[]
  /** The primary best lap's odometer → the adopted lap's; two knots: the plain fraction. */
  readonly toRef: Warp | null
  /** Per lap of `ref`: its loop fitted here, or null (refused, or too few points). */
  readonly fits: Map<number, LoopFit | null>
  /** Per primary lap: the adopted lap's odometer → its own. */
  readonly base: Map<number, Warp | null>
}

/** render_cache.reference_fit_loop: the quickest lap not out of the bests, else the quickest valid one. */
function fitTarget(s: Session): Trace | null {
  const by = s.laps.filter((l) => l.valid).sort((a, b) => a.timeS - b.timeS)
  const lap = by.find((l) => l.clean) ?? by[0]
  const t = lap ? lapTrace(s, lap) : null
  return t && t.x.length >= 10 ? t : null
}

function fitOf(primary: Session, ref: Session, lap: Lap): LoopFit | null {
  const a = lapTrace(ref, lap), b = fitTarget(primary)
  if (!a || !b || a.x.length < 10) return null
  const f = fitLoop(a, b)
  return drawable(f) ? f : null
}

/** Load `ref` as `primary`'s reference: the guards, then the fit and the alignment (some tens of ms,
 *  once). Keep the answer: every reader below takes it. A new Session object needs a new one. */
export function crossRef(primary: Session, ref: Session, o: AdmitOptions = {}): { ok: true; cross: CrossRef } | { ok: false; reason: string } {
  const may: Admission = o.held ? { ok: true, geometric: primary.track.name === null || ref.track.name === null } : admitReference(primary, ref, o)
  if (!may.ok) return may
  const adopted = bestLap(ref)!, rc = cols(ref, adopted)!
  const fit = fitOf(primary, ref, adopted)
  const best = bestLap(primary), bc = best && cols(primary, best)
  let toRef: Warp | null = null
  if (bc && last(bc.dist) > 0) {
    const total = last(bc.dist), k = primary.corners
    let w: Alignment = null
    if (fit && k?.list.length && k.refLapN === best.n) {
      const mine = lapTrace(primary, best), theirs = lapTrace(ref, adopted)!
      // corner_model.reference_alignment: at the corners' own edges, no shift and no anchor (the fit placed it).
      w = lapAlignment(k.list.flatMap((c) => [c.startDist, c.endDist]), k.refDistM, last(rc.dist), mine,
        { ...apply(fit, theirs), d: theirs.d }, [0, 0], null)
    }
    toRef = w && Math.abs(last(w[0]) - total) <= 1e-6 ? { best: w[0], lap: w[1] }
      : { best: Float64Array.of(0, total), lap: Float64Array.of(0, last(rc.dist)) }
  }
  const med = medianLapM(primary)
  const lapChoices = ref.laps.filter((l) => {
    if (!l.valid) return false
    const c = l === adopted ? rc : cols(ref, l)
    return l === adopted || (!!c && last(c.dist) > 0 && inBand(med, last(c.dist)))
  }).map((l) => l.n)
  return { ok: true, cross: { primary, ref, adopted, geometric: may.geometric, label: referenceName(ref) ?? (o.fileLabel || 'reference'),
    lapChoices, toRef, fits: new Map([[adopted.n, fit]]), base: new Map() } }
}

/** Session._baseline_warp: `best` holds the ADOPTED lap's odometer here. */
function baseWarp(c: CrossRef, lap: Lap): Warp | null {
  let w = c.base.get(lap.n)
  if (w === undefined) {
    const own = warpToBest(c.primary, lap, bestLap(c.primary)), r = c.toRef
    w = null
    if (own && r) {
      const k = Float64Array.from(new Set([...own.best, ...r.best])).sort()
      w = { best: interp(k, r.best, r.lap), lap: interp(k, own.best, own.lap) }
    }
    c.base.set(lap.n, w)
  }
  return w
}

const usable = (s: Session, n: number): { lap: Lap; c: Cols } | null => {
  const lap = lapOf(s, n), c = lap && cols(s, lap)
  return lap && c && last(c.dist) > 0 ? { lap, c } : null
}
/** Session.at_flag: from a microsecond before its finish a lap states its finished gap. */
const atFlag = (lap: Lap, tIn: number): boolean => tIn >= lap.timeS - 1e-6

// --- Δ and place -----------------------------------------------------------------------------------
/** Session.delta_at_lap: lap `a`'s Δ against the adopted lap, `tIn` seconds into lap a (+ = behind). */
export function deltaToRef(x: CrossRef, a: number, tIn: number): number | null {
  const A = usable(x.primary, a), rc = cols(x.ref, x.adopted)!
  if (!A) return null
  const d = at(tIn, A.c.elapsed, A.c.dist), w = baseWarp(x, A.lap)
  const there = isReal(w) ? at(d, w!.lap, w!.best) : d / last(A.c.dist) * last(rc.dist)
  return at(tIn, A.c.elapsed, A.c.elapsed) - at(there, rc.dist, rc.elapsed)
}

/** Session.lap_delta_shown, pane A's badge: `deltaToRef`, and from the flag the printed times' difference. */
export function deltaToRefShown(x: CrossRef, a: number, tIn: number): number | null {
  const d = deltaToRef(x, a, tIn), lap = lapOf(x.primary, a)
  return d !== null && atFlag(lap!, tIn) ? printedGapS(lap!.timeS, last(cols(x.ref, x.adopted)!.elapsed)) : d
}

/** Session._reference_place_on_lap, as seconds into lap `a` where the other recording's lap `b` is `tB`
 *  seconds in: pane A's time for pane B's place. */
export function elapsedAtRef(x: CrossRef, a: number, b: number, tB: number): number | null {
  const A = usable(x.primary, a), B = usable(x.ref, b)
  if (!A || !B) return null
  const f = Math.min(Math.max(at(tB, B.c.elapsed, B.c.dist) / last(B.c.dist), 0), 1)
  const w = warpToBest(x.primary, A.lap, bestLap(x.primary)), r = x.toRef
  const own = b === x.adopted.n ? null : warpToBest(x.ref, B.lap, x.adopted)
  let d = f * last(A.c.dist)
  if (w && r && (own || b === x.adopted.n) && (isReal(w) || isReal(r) || isReal(own))) {
    let q = f * last(B.c.dist)
    if (own) q = at(q, own.lap, own.best)
    d = at(at(q, r.lap, r.best), w.best, w.lap)
  }
  return at(d, A.c.dist, A.c.elapsed)
}

/** Session.reference_delta_vs_lap: lap `b` of the other recording, `tB` seconds in, against lap `a`. */
export function refDelta(x: CrossRef, a: number, b: number, tB: number): number | null {
  const e = elapsedAtRef(x, a, b, tB)
  if (e === null) return null
  const c = cols(x.ref, lapOf(x.ref, b)!)!
  return at(tB, c.elapsed, c.elapsed) - e
}

/** Session.reference_delta_shown, pane B's badge. */
export function refDeltaShown(x: CrossRef, a: number, b: number, tB: number): number | null {
  const d = refDelta(x, a, b, tB), lap = lapOf(x.ref, b)
  return d !== null && atFlag(lap!, tB) ? printedGapS(lap!.timeS, lapOf(x.primary, a)!.timeS) : d
}

/** CompareController.fanout_seek_b: seconds into the other recording's lap `b` at the place lap `a` is
 *  `tIn` seconds in — where pane B settles. (The half frame a paused seek adds is the player's.) */
export function refElapsedAtPlace(x: CrossRef, a: number, b: number, tIn: number): number | null {
  const p = crossPlace(x, a, b)
  return p && placeAt(p, usable(x.primary, a)!.c, usable(x.ref, b)!.c, tIn)[1]
}
/** WEB-192: what that place is read from, for the export's worker; null where either lap has no odometer to read. */
export function crossPlace(x: CrossRef, a: number, b: number): CrossPlace | null {
  const A = usable(x.primary, a), B = usable(x.ref, b)
  return A && B ? { w: baseWarp(x, A.lap), own: warpToBest(x.ref, B.lap, x.adopted) } : null
}

/** CornerModel.reference_corner_stats: the adopted lap through THIS recording's corners, each at its place on that lap; what a lap's
 *  corners are then measured against. Null where this recording has none. */
export function refCorners(x: CrossRef): CornerStat[] | null {
  const k = x.primary.corners, c = cols(x.ref, x.adopted)!
  if (!k?.list.length) return null
  return lapCornerStats(k.list.map((q) => ({ enter: q.startDist, exit: q.endDist })), k.refDistM, { d: c.dist, v: c.speed, elapsed: c.elapsed },
    x.toRef && [x.toRef.best, x.toRef.lap]).stats
}

/** Session.delta's curves with a reference loaded, on the ADOPTED lap's 400-point grid: metres along it,
 *  lap `a`'s Δ and speed at that place, the reference's own speed (m/s), and lap `a`'s own metres and seconds there. */
export interface RefCurves { dist: Float64Array; deltaS: Float64Array; speed: Float64Array; refSpeed: Float64Array; own: Float64Array; t: Float64Array }
export function refCurves(x: CrossRef, a: number): RefCurves | null {
  const A = usable(x.primary, a), rc = cols(x.ref, x.adopted)!
  if (!A) return null
  const g = DELTA_S_GRID, total = last(rc.dist)
  const frac = (c: Cols) => c.dist.map((v) => v / last(c.dist))
  const dist = g.map((s) => s * total), w = baseWarp(x, A.lap), rf = frac(rc)
  const [q, xp] = isReal(w) ? [interp(dist, w!.best, w!.lap), A.c.dist] : [g, frac(A.c)]
  const e = interp(q, xp, A.c.elapsed), re = interp(g, rf, rc.elapsed)
  return { dist, deltaS: e.map((v, i) => v - re[i]!), speed: interp(q, xp, A.c.speed), refSpeed: interp(g, rf, rc.speed), own: isReal(w) ? q : g.map((f) => f * last(A.c.dist)), t: e }
}

/** Session.reference_overlay_xy: lap `b` of the other recording as a closed line in THIS recording's local
 *  metres; null where the fit is refused. The first ask for a lap pays its fit. */
export function refLine(x: CrossRef, b: number = x.adopted.n): Pts | null {
  let f = x.fits.get(b)
  if (f === undefined) {
    const lap = lapOf(x.ref, b)
    x.fits.set(b, f = lap ? fitOf(x.primary, x.ref, lap) : null)
  }
  return f && f.ring
}

/** The map ghost (reference_overlay_index_at_progress): pane B's kart on `refLine`, `tB` seconds into its lap. */
export function refGhost(x: CrossRef, b: number, tB: number): [number, number] | null {
  const line = refLine(x, b), B = line && usable(x.ref, b)
  if (!B) return null
  const f = Math.min(Math.max(at(tB, B.c.elapsed, B.c.dist) / last(B.c.dist), 0), 1), m = line.x.length
  const i = Math.min(pyRound(f * (m - 1)), m - 1)
  return [line.x[i]!, line.y[i]!]
}

// --- what the panes say ------------------------------------------------------------------------------
/** Whether a gap between lap `a` here and lap `b` there reads neutral: either is ⚠ in its own recording.
 *  Pane A's Δ and the seam ask it of the adopted lap, pane B's of the lap it shows. */
export const gapNeutral = (x: CrossRef, a: number, b: number = x.adopted.n): boolean =>
  [lapOf(x.primary, a), lapOf(x.ref, b)].some((l) => !!l && l.valid && !l.clean)

/** The chip: "▶ reference: 2026-11-15 16:00 · best lap 0:46.808", with `UNVERIFIED` on a match by place. */
export const refChip = (x: CrossRef): string => `▶ reference: ${x.label}${x.geometric ? UNVERIFIED : ''}`

/** Pane B's caption (CompareController._cross_caption_b, but for "the Δ charts and lap table": of that table's two views only the
 *  corners follow a reference, there as here). */
export function paneBCaption(x: CrossRef, b: number): string {
  const said = `${x.label} · lap ${b} · ${fmtTime(lapOf(x.ref, b)?.timeS ?? NaN)}`
  return b === x.adopted.n ? said
    : `${said} — this pane only; the Δ chart and the corners' Δ still compare against lap ${x.adopted.n}, this reference's best`
}
/** Pane B's picker item. */
export const refChoiceLabel = (x: CrossRef, b: number): string => `lap ${b}  (${fmtTime(lapOf(x.ref, b)?.timeS ?? NaN)})`

/** The seam's pair, or null: the seam is hidden while pane B shows another lap than its Δ is measured to. */
export const seamCaption = (x: CrossRef, a: number, b: number): string | null =>
  b === x.adopted.n ? `lap ${a} vs ref lap ${x.adopted.n}` : null
