// What the drawn drive is painted from (WEB-290): the laps laid on one another and turned, who has which part, and the camera. Pure.
import { hundredths } from '../app/format'
import type { LapTrace } from '../social/contracts'
import { atFraction, fractionAt } from '../social/maths'
import { WIDE, type Drive, type DriveLap } from './driveDraw'
import { gainRate, lossIn, mix, offsetTo, winners } from './mapSums'
import type { CornerCard, Part } from './types'
import type { Ink } from './useCanvas'

/** What the camera shows from top to foot where the lap is slowest and where it is quickest, m, so it goes nearer in a corner; and it looks this far ahead, s. */
const NEAR_M = 36, FAR_M = 95, AHEAD_S = 0.45, CALM_S = 1.1
export type DriveInk = Pick<Ink, 'slots' | 'gain' | 'loss' | 'fg3' | 'speed'>
export type DriveShows = 'quicker' | 'gain' | 'speed'
export interface DriveAsk { /** North up. */ north?: boolean; /** The reference first. */ laps: readonly LapTrace[]; /** Which colour and number each has: by default its place. */ slots?: readonly number[]; ink: DriveInk; parts?: readonly Part[]; /** Parts of two laps that tell only together (spread.ts). */ runs?: Parameters<typeof winners>[1]; /** Corners told with the way out of them (spread.ts outsOn): the figure is that of both. */ outs?: readonly { from: number; ms: number }[]; corners?: readonly CornerCard[]; /** Whose losses the corners say. */ focus?: number; shows?: DriveShows }

/** The turn at which the lap is largest in a wide picture, radians: none where that wins nothing. */
export function turnOf(l: Pick<LapTrace, 'x' | 'y'>, wide = WIDE * 1.3): number {
  let best = 0, most = 0
  for (let deg = -90; deg < 90; deg += 5) {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), xs = l.x.map((x, i) => x * c - l.y[i]! * s), ys = l.x.map((x, i) => x * s + l.y[i]! * c)
    const k = Math.min(wide / (Math.max(...xs) - Math.min(...xs) || 1), 1 / (Math.max(...ys) - Math.min(...ys) || 1)) * (deg ? 1 : 1.05)
    if (k > most) { most = k; best = a }
  }
  return best
}
/** The mean over `s` seconds either side, by the lap's clock. */
function calm(v: readonly number[], t: readonly number[], s: number): number[] {
  const sum = [0], n = v.length
  for (const x of v) sum.push(sum[sum.length - 1]! + x)
  let a = 0, b = 0
  return v.map((_, i) => { while (t[i]! - t[a]! > s) a++; while (b < n - 1 && t[b + 1]! - t[i]! <= s) b++; return (sum[b + 1]! - sum[a]!) / (b + 1 - a) })
}
export function driveOf({ laps, slots, ink, parts = [], runs, outs, corners = [], focus = 1, shows = 'quicker', north }: DriveAsk): Drive {
  const ref = laps[0]!, a = north ? 0 : turnOf(ref), c = Math.cos(a), s = Math.sin(a), turned = (x: number, y: number): [number, number] => [x * c - y * s, x * s + y * c]
  const lines = laps.map((l, i): DriveLap => { const [ox, oy] = i ? offsetTo(l, ref) : [0, 0], p = l.x.map((x, k) => turned(x + ox, l.y[k]! + oy)), slot = slots?.[i] ?? i; return { x: p.map((q) => q[0]), y: p.map((q) => q[1]), t: [...l.t], ink: ink.slots[slot]!, n: slot + 1 } })
  const own = lines[0]!, n = own.x.length - 1, x0 = Math.min(...own.x), y0 = Math.min(...own.y)
  const ahead = own.t.map((t) => fractionAt(own.t, t + AHEAD_S)), at = (v: readonly number[]) => calm(ahead.map((f) => atFraction(v, f)), own.t, 0.5)
  const m = calm(ref.speed.map((v) => NEAR_M + ((FAR_M - NEAR_M) * (v - ref.minSpeed)) / (ref.maxSpeed - ref.minSpeed || 1)), own.t, CALM_S)
  const who = parts.length && laps.length > 1 ? winners(parts, runs) : [], run = laps[focus] ?? ref, gain = shows === 'gain' && run !== ref ? gainRate(run, ref) : null, v = gain ?? (shows === 'speed' ? run.speed : null)
  const lo = gain ? -0.01 : run.minSpeed, hi = gain ? 0.01 : run.maxSpeed, ramp = gain ? [ink.gain, ink.fg3, ink.loss] : ink.speed, STEPS = 120
  return {
    laps: lines, lengthM: ref.lengthM, cam: { x: at(own.x), y: at(own.y), m }, all: { x: x0, y: y0, w: Math.max(...own.x) - x0, h: Math.max(...own.y) - y0 },
    bands: v ? Array.from({ length: STEPS }, (_, i) => ({ from: i / STEPS, to: (i + 1) / STEPS, ink: mix(ramp, (atFraction(v, (i + 0.5) / STEPS) - lo) / (hi - lo || 1)) })) : parts.map((p, i) => ({ from: p.from, to: p.to, ink: who[i] == null ? null : lines[who[i]!]!.ink })),
    corners: corners.map((q) => {
      const p = parts[q.part], out = outs?.find((o) => o.from === q.part), d = out ? out.ms / 1000 : p && laps.length > 1 ? lossIn(p, focus) : null, [x, y] = [atFraction(own.x, q.apex), atFraction(own.y, q.apex)], cx = (atFraction(own.x, q.enter) + atFraction(own.x, q.exit)) / 2 - x, cy = (atFraction(own.y, q.enter) + atFraction(own.y, q.exit)) / 2 - y, l = Math.hypot(cx, cy) || 1
      return { name: `C${q.n}${out ? ' and out' : ''}`, says: d === null ? '' : `${d > 0 ? '+' : '−'}${hundredths(Math.round(1000 * d))}`, ink: d === null ? '' : d > 0 ? ink.loss : ink.gain, x, y, ox: -cx / l, oy: -cy / l, by: Math.abs(d ?? 0) }
    }).sort((p, q) => q.by - p.by).map(({ by: _, ...q }) => q),
    marks: corners.flatMap((q) => q.laps.flatMap((t, lap): Drive['marks'] => {
      const l = laps[lap]
      if (!l) return []
      let slow = Math.round(q.enter * n)
      for (let k = slow; k <= Math.round(q.exit * n); k++) if (l.speed[k]! < l.speed[slow]!) slow = k
      return [...(t.brakeM === null ? [] : [{ lap, at: Math.max(0, q.apex - t.brakeM / ref.lengthM), is: 'brake' as const }]), { lap, at: slow / n, is: 'slow' as const }]
    })),
  }
}
