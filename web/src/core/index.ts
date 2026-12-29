// The WASM lap core (WEB-11): a typed, promise-based wrapper over web/public/core.wasm, the
// desktop's C++ pacer/laps + pacer/geometry compiled unchanged (web/core/build.sh, C ABI in
// web/core/api.cpp).
//
// Units, as everywhere in Pacer: lat/lon DEGREES, altitude METRES, speeds M/S, times SECONDS (on
// whatever clock the caller feeds; the desktop feeds the GPS true-clock axis), x/y LOCAL METRES in
// the coordinate system set by Laps.setOrigin. Timing lines are LOCAL METRES; the core maps them
// to lon/lat itself for the crossing test. Mixing local and GPS coordinates is the core's main
// hazard: never pass degrees as a Line.
//
// The desktop's calling order (studio/load.py load_recording), which Laps enforces:
//   1. laps.setPoints({lat, lon, alt, fullSpeed, t})        every fix, time order
//   2. laps.setOrigin(laps.centreOrigin())                   min/max centre, altitude 0
//   3. laps.setLines(start, sectors?)                        -> lap count (runs Laps::Update)
//   4. laps.laps() / laps.lapColumns(i) / laps.trackColumns() / laps.sectors()
// A known track's line comes from csLocal() of its lat/lon endpoints about the same origin
// (studio/tracks.py start_line_segment).
//
// core.wasm is built without wasm exceptions, so a bad index would abort the instance: every
// method validates its arguments first and throws a plain Error. Should the instance trap anyway,
// the Core is marked dead and every later call throws.
//
// Works in a browser Worker (loadCore() fetches core.wasm from the Vite base URL, or pass a URL)
// and in Node (pass the bytes). Imports nothing outside web/src/core/.

/** A timing line [x1, y1, x2, y2] in LOCAL METRES. */
export type Line = readonly [number, number, number, number]

/** A coordinate-system origin: degrees, degrees, metres. */
export interface Origin { lat: number; lon: number; alt: number }

/** The trace fed to Laps.setPoints: parallel columns of equal, non-zero length. */
export interface PointsInput {
  lat: Float64Array          // degrees
  lon: Float64Array          // degrees
  alt: Float64Array          // metres
  fullSpeed: Float64Array    // m/s, the 3D GPS speed (the column every speed trace reads)
  t: Float64Array            // seconds, strictly the caller's clock, echoed back unchanged
  groundSpeed?: Float64Array // m/s, 2D; carried, feeds nothing (default: fullSpeed)
  timestampMs?: Float64Array // whole ms; carried, feeds nothing (default: 0)
}

/** One lap as the core segments it. Indices are into the array given to setPoints. */
export interface LapInfo {
  startT: number     // s, the interpolated start crossing
  endT: number       // s, the interpolated finish crossing (the next lap's start)
  timeS: number      // s, endT - startT
  distanceM: number  // m, gap-aware odometer over the lap
  entrySpeed: number // m/s at the start crossing
  startIdx: number   // first raw fix after the start crossing
  endIdx: number     // first raw fix after the finish crossing: raw fixes [startIdx, endIdx)
  sampleCount: number // endIdx - startIdx + 2: start crossing + raw fixes + finish crossing
}

/** Per-point columns, all one length (LapColumns / TrackColumns in laps.hpp). */
export interface Columns {
  t: Float64Array         // s
  x: Float64Array         // local m
  y: Float64Array         // local m
  fullSpeed: Float64Array // m/s
  dist: Float64Array      // m, cumulative from the first row
}

/** A raw geometric sector crossing (not the desktop's per-lap splits). */
export interface SectorInfo { timeS: number; startT: number; entrySpeed: number }

export interface Core {
  readonly abiVersion: number
  createLaps(): Laps
  /** CoordinateSystem(origin).Local for each fix -> local metres. `alt` defaults to 0. */
  csLocal(origin: Origin, lat: Float64Array, lon: Float64Array, alt?: Float64Array):
    { x: Float64Array; y: Float64Array; z: Float64Array }
  /** CoordinateSystem(origin).Global for each local point -> degrees/metres. `z` defaults to 0. */
  csGlobal(origin: Origin, x: Float64Array, y: Float64Array, z?: Float64Array):
    { lat: Float64Array; lon: Float64Array; alt: Float64Array }
  /** Segment::IntersectionRatio: where (fx,fy)->(sx,sy) properly crosses `line`, or null. */
  segmentRatio(line: Line, fx: number, fy: number, sx: number, sy: number): number | null
}

export interface Laps {
  setPoints(p: PointsInput): void
  /** {lonMin, latMin, lonMax, latMax} over the raw fixes, degrees. */
  minMax(): { lonMin: number; latMin: number; lonMax: number; latMax: number }
  /** The desktop's origin: the centre of minMax(), altitude 0. Does not set it. */
  centreOrigin(): Origin
  setOrigin(o: Origin): void
  /** Set the start line (+ sector lines) and segment. Returns the lap count. */
  setLines(start: Line, sectors?: readonly Line[]): number
  /** The core's fallback line: 10 m square to travel near the median fix (zeros if none). */
  pickRandomStart(): Line
  readonly pointCount: number
  readonly lapCount: number
  lap(i: number): LapInfo
  laps(): LapInfo[]
  lapColumns(i: number): Columns
  trackColumns(): Columns
  sectors(): SectorInfo[]
  /** Frees the native object; the Laps is unusable afterwards. */
  dispose(): void
}

export const ABI_VERSION = 1

type Ptr = number
interface Exports {
  memory: WebAssembly.Memory
  _initialize(): void
  pc_alloc(bytes: number): Ptr
  pc_free(p: Ptr): void
  pc_abi_version(): number
  pc_laps_new(): Ptr
  pc_laps_free(h: Ptr): void
  pc_laps_set_points(h: Ptr, lat: Ptr, lon: Ptr, alt: Ptr, fs: Ptr, gs: Ptr, ts: Ptr, t: Ptr,
    n: number): void
  pc_laps_set_origin(h: Ptr, lat: number, lon: number, alt: number): void
  pc_laps_min_max(h: Ptr, out: Ptr): void
  pc_laps_set_lines(h: Ptr, start: Ptr, sectors: Ptr, n: number): number
  pc_laps_pick_random_start(h: Ptr, out: Ptr): void
  pc_laps_point_count(h: Ptr): number
  pc_laps_count(h: Ptr): number
  pc_laps_sample_count(h: Ptr, i: number): number
  pc_lap_info(h: Ptr, i: number, out: Ptr): void
  pc_lap_columns(h: Ptr, i: number, out: Ptr): void
  pc_track_columns(h: Ptr, out: Ptr): void
  pc_sectors_recorded(h: Ptr): number
  pc_sector_info(h: Ptr, k: number, out: Ptr): void
  pc_cs_local(lat0: number, lon0: number, alt0: number, lat: Ptr, lon: Ptr, alt: Ptr, n: number,
    ox: Ptr, oy: Ptr, oz: Ptr): void
  pc_cs_global(lat0: number, lon0: number, alt0: number, x: Ptr, y: Ptr, z: Ptr, n: number,
    olat: Ptr, olon: Ptr, oalt: Ptr): void
  pc_segment_ratio(seg: Ptr, fx: number, fy: number, sx: number, sy: number): number
}

export type CoreSource = string | URL | ArrayBuffer | ArrayBufferView | WebAssembly.Module

function defaultUrl(): string {
  // Vite sets import.meta.env.BASE_URL; elsewhere (Node, a bare worker) fall back to the root.
  const env = (import.meta as unknown as { env?: { BASE_URL?: string } }).env
  return `${env?.BASE_URL ?? '/'}core.wasm`
}

/** Instantiate core.wasm. `source`: a URL to fetch, the bytes, or a compiled Module. */
export async function loadCore(source: CoreSource = defaultUrl()): Promise<Core> {
  let mod: WebAssembly.Module
  if (source instanceof WebAssembly.Module) {
    mod = source
  } else if (typeof source === 'string' || source instanceof URL) {
    const res = await fetch(source, { cache: 'force-cache' })   // its address has its version (app/boot.ts coreUrl): the one kept is the one, and the server need not be asked (SRV-96)
    if (!res.ok) throw new Error(`core.wasm: HTTP ${res.status} for ${String(source)}`)
    mod = await WebAssembly.compile(await res.arrayBuffer())
  } else {
    const bytes = ArrayBuffer.isView(source)
      ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
      : new Uint8Array(source)
    // TS 5.9's DOM lib takes only ArrayBuffer-backed views; a SharedArrayBuffer view compiles too.
    mod = await WebAssembly.compile(bytes as Uint8Array<ArrayBuffer>)
  }
  const fail = (what: string) => () => { throw new Error(`core.wasm called ${what}`) }
  const imports: WebAssembly.Imports = {
    env: { emscripten_notify_memory_growth: () => { /* views are re-made per call */ } },
    wasi_snapshot_preview1: { proc_exit: fail('proc_exit'), fd_write: fail('fd_write') },
  }
  const inst = await WebAssembly.instantiate(mod, imports)
  const ex = inst.exports as unknown as Exports
  ex._initialize()
  const abi = ex.pc_abi_version()
  if (abi !== ABI_VERSION) throw new Error(`core.wasm ABI ${abi}, this wrapper speaks ${ABI_VERSION}`)
  return new WasmCore(ex, ex.memory)
}

// ------------------------------------------------------------------------------------ internals

function check(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg)
}

function checkLine(l: Line, what: string): void {
  check(Array.isArray(l) && l.length === 4, `${what}: a line is [x1, y1, x2, y2]`)
  for (const v of l) check(Number.isFinite(v), `${what}: non-finite coordinate ${v}`)
  check(l[0] !== l[2] || l[1] !== l[3], `${what}: zero-length line`)
}

function checkOrigin(o: Origin): void {
  check(o && Number.isFinite(o.lat) && Number.isFinite(o.lon) && Number.isFinite(o.alt),
    'origin: lat/lon/alt must be finite')
  check(Math.abs(o.lat) <= 90 && Math.abs(o.lon) <= 180, 'origin: lat/lon out of range (degrees?)')
}

function checkCols(cols: Record<string, Float64Array | undefined>, need: string[]): number {
  let n = -1
  for (const [k, a] of Object.entries(cols)) {
    if (a === undefined) {
      check(!need.includes(k), `${k}: missing`)
      continue
    }
    check(a instanceof Float64Array, `${k}: must be a Float64Array`)
    if (n < 0) n = a.length
    check(a.length === n, `${k}: length ${a.length} != ${n}`)
  }
  check(n > 0, 'empty input')
  return n
}

class WasmCore implements Core {
  readonly abiVersion = ABI_VERSION
  dead = false

  readonly ex: Exports
  readonly mem: WebAssembly.Memory

  constructor(ex: Exports, mem: WebAssembly.Memory) {
    this.ex = ex
    this.mem = mem
  }

  /** Run `fn` with scratch blocks of `sizes` doubles (each copied from `init` when given). */
  scratch<T>(sizes: number[], init: (Float64Array | undefined)[], fn: (p: Ptr[]) => T): T {
    check(!this.dead, 'core.wasm trapped earlier; load a new core')
    const ptrs: Ptr[] = []
    try {
      for (let i = 0; i < sizes.length; i++) {
        if (sizes[i] === 0) { ptrs.push(0); continue }
        const p = this.ex.pc_alloc(sizes[i] * 8)
        check(p !== 0, 'core.wasm: out of memory')
        ptrs.push(p)
        const src = init[i]
        if (src) new Float64Array(this.mem.buffer, p, sizes[i]).set(src)
      }
      return fn(ptrs)
    } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) {
        this.dead = true
        throw new Error(`core.wasm trapped: ${e.message}`)
      }
      throw e
    } finally {
      if (!this.dead) for (const p of ptrs) if (p) this.ex.pc_free(p)
    }
  }

  /** A copy of `n` doubles at `p` (memory may grow later; never hand out a view). */
  read(p: Ptr, n: number): Float64Array {
    return new Float64Array(this.mem.buffer, p, n).slice()
  }

  createLaps(): Laps {
    check(!this.dead, 'core.wasm trapped earlier; load a new core')
    return new WasmLaps(this, this.ex.pc_laps_new())
  }

  csLocal(origin: Origin, lat: Float64Array, lon: Float64Array, alt?: Float64Array) {
    checkOrigin(origin)
    const n = checkCols({ lat, lon, alt }, ['lat', 'lon'])
    return this.scratch([n, n, alt ? n : 0, n, n, n], [lat, lon, alt], (p) => {
      this.ex.pc_cs_local(origin.lat, origin.lon, origin.alt, p[0], p[1], p[2], n, p[3], p[4], p[5])
      return { x: this.read(p[3], n), y: this.read(p[4], n), z: this.read(p[5], n) }
    })
  }

  csGlobal(origin: Origin, x: Float64Array, y: Float64Array, z?: Float64Array) {
    checkOrigin(origin)
    const n = checkCols({ x, y, z }, ['x', 'y'])
    return this.scratch([n, n, z ? n : 0, n, n, n], [x, y, z], (p) => {
      this.ex.pc_cs_global(origin.lat, origin.lon, origin.alt, p[0], p[1], p[2], n, p[3], p[4], p[5])
      return { lat: this.read(p[3], n), lon: this.read(p[4], n), alt: this.read(p[5], n) }
    })
  }

  segmentRatio(line: Line, fx: number, fy: number, sx: number, sy: number): number | null {
    checkLine(line, 'segmentRatio')
    for (const v of [fx, fy, sx, sy]) check(Number.isFinite(v), 'segmentRatio: non-finite point')
    const r = this.scratch([4], [Float64Array.from(line)],
      (p) => this.ex.pc_segment_ratio(p[0], fx, fy, sx, sy))
    return r < 0 ? null : r
  }
}

class WasmLaps implements Laps {
  private h: Ptr
  private hasPoints = false
  private hasOrigin = false
  private segmented = false

  private readonly core: WasmCore

  constructor(core: WasmCore, h: Ptr) {
    this.core = core
    this.h = h
  }

  private live(): Ptr {
    check(this.h !== 0, 'Laps used after dispose()')
    check(!this.core.dead, 'core.wasm trapped earlier; load a new core')
    return this.h
  }

  setPoints(p: PointsInput): void {
    const h = this.live()
    const n = checkCols({ lat: p.lat, lon: p.lon, alt: p.alt, fullSpeed: p.fullSpeed, t: p.t,
      groundSpeed: p.groundSpeed, timestampMs: p.timestampMs }, ['lat', 'lon', 'alt', 'fullSpeed', 't'])
    for (let i = 0; i < n; i++) {
      check(Number.isFinite(p.lat[i]) && Number.isFinite(p.lon[i]), `fix ${i}: non-finite lat/lon`)
      check(Number.isFinite(p.t[i]), `fix ${i}: non-finite time`)
    }
    const gs = p.groundSpeed, ts = p.timestampMs
    this.core.scratch([n, n, n, n, gs ? n : 0, ts ? n : 0, n],
      [p.lat, p.lon, p.alt, p.fullSpeed, gs, ts, p.t], (q) =>
        this.core.ex.pc_laps_set_points(h, q[0], q[1], q[2], q[3], q[4], q[5], q[6], n))
    this.hasPoints = true
    this.segmented = false
  }

  minMax() {
    const h = this.live()
    check(this.hasPoints, 'minMax: setPoints first')
    const m = this.core.scratch([4], [], (q) => {
      this.core.ex.pc_laps_min_max(h, q[0])
      return this.core.read(q[0], 4)
    })
    return { lonMin: m[0], latMin: m[1], lonMax: m[2], latMax: m[3] }
  }

  centreOrigin(): Origin {
    const m = this.minMax()
    // Exactly studio/load.py: clat, clon = (mn.y + mx.y) / 2, (mn.x + mx.x) / 2; altitude 0.
    return { lat: (m.latMin + m.latMax) / 2, lon: (m.lonMin + m.lonMax) / 2, alt: 0 }
  }

  setOrigin(o: Origin): void {
    const h = this.live()
    checkOrigin(o)
    this.core.scratch([], [], () => this.core.ex.pc_laps_set_origin(h, o.lat, o.lon, o.alt))
    this.hasOrigin = true
    this.segmented = false
  }

  setLines(start: Line, sectors: readonly Line[] = []): number {
    const h = this.live()
    check(this.hasPoints && this.hasOrigin, 'setLines: setPoints and setOrigin first')
    checkLine(start, 'start line')
    sectors.forEach((s, k) => checkLine(s, `sector line ${k}`))
    const flat = new Float64Array(4 * sectors.length)
    sectors.forEach((s, k) => flat.set(s, 4 * k))
    const n = this.core.scratch([4, flat.length], [Float64Array.from(start), flat],
      (q) => this.core.ex.pc_laps_set_lines(h, q[0], q[1], sectors.length))
    this.segmented = true
    return n
  }

  pickRandomStart(): Line {
    const h = this.live()
    check(this.hasPoints && this.hasOrigin, 'pickRandomStart: setPoints and setOrigin first')
    const m = this.core.scratch([4], [], (q) => {
      this.core.ex.pc_laps_pick_random_start(h, q[0])
      return this.core.read(q[0], 4)
    })
    return [m[0], m[1], m[2], m[3]]
  }

  get pointCount(): number { return this.core.ex.pc_laps_point_count(this.live()) }
  get lapCount(): number { return this.segmented ? this.core.ex.pc_laps_count(this.live()) : 0 }

  private checkLap(i: number): Ptr {
    const h = this.live()
    check(this.segmented, 'no laps: setLines first')
    check(Number.isInteger(i) && i >= 0 && i < this.core.ex.pc_laps_count(h),
      `lap ${i} out of range (0..${this.core.ex.pc_laps_count(h) - 1})`)
    return h
  }

  lap(i: number): LapInfo {
    const h = this.checkLap(i)
    const v = this.core.scratch([7], [], (q) => {
      this.core.ex.pc_lap_info(h, i, q[0])
      return this.core.read(q[0], 7)
    })
    return { startT: v[0], endT: v[1], timeS: v[2], distanceM: v[3], entrySpeed: v[4],
      startIdx: v[5], endIdx: v[6], sampleCount: v[6] - v[5] + 2 }
  }

  laps(): LapInfo[] {
    const out: LapInfo[] = []
    for (let i = 0; i < this.lapCount; i++) out.push(this.lap(i))
    return out
  }

  private cols(n: number, fill: (out: Ptr) => void): Columns {
    return this.core.scratch([5 * n], [], (q) => {
      fill(q[0])
      const all = this.core.read(q[0], 5 * n)
      return { t: all.subarray(0, n), x: all.subarray(n, 2 * n), y: all.subarray(2 * n, 3 * n),
        fullSpeed: all.subarray(3 * n, 4 * n), dist: all.subarray(4 * n, 5 * n) }
    })
  }

  lapColumns(i: number): Columns {
    const h = this.checkLap(i)
    const n = this.core.ex.pc_laps_sample_count(h, i)
    return this.cols(n, (out) => this.core.ex.pc_lap_columns(h, i, out))
  }

  trackColumns(): Columns {
    const h = this.live()
    check(this.hasPoints && this.hasOrigin, 'trackColumns: setPoints and setOrigin first')
    const n = this.core.ex.pc_laps_point_count(h)
    return this.cols(n, (out) => this.core.ex.pc_track_columns(h, out))
  }

  sectors(): SectorInfo[] {
    const h = this.live()
    if (!this.segmented) return []
    const k = this.core.ex.pc_sectors_recorded(h)
    const out: SectorInfo[] = []
    for (let j = 0; j < k; j++) {
      const v = this.core.scratch([3], [], (q) => {
        this.core.ex.pc_sector_info(h, j, q[0])
        return this.core.read(q[0], 3)
      })
      out.push({ timeS: v[0], startT: v[1], entrySpeed: v[2] })
    }
    return out
  }

  dispose(): void {
    if (this.h !== 0 && !this.core.dead) this.core.ex.pc_laps_free(this.h)
    this.h = 0
  }
}
