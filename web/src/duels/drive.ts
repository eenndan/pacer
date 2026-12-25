// A sample opponent drives a lap for a duel (WEB-221): one of the sample laps driven again, with a corner here and there won or lost, at their own pace give
// or take a percent. It is shared as they would share it, so it is a lap like any other: on the board, to be watched, compared and learned from.
import { api } from '../social/api'
import type { LapPost, LapTelemetry } from '../social/contracts'
import { LocalApi } from '../social/localApi'
import { makeTrace, ranked, TELEMETRY_N } from '../social/maths'
import { rng } from '../social/synthetic'
import type { KeptDuel } from '../community/api/duels'
import { reader } from '../community/reader'

const seedOf = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0 }

/** `base` again in `lapTimeS`: the clock stretched here and pressed there, the speeds with it, the line half a metre off. */
export function again(base: LapTelemetry, lapTimeS: number, r: () => number): { trace: LapPost['trace']; telemetry: LapTelemetry } | null {
  const n = base.t.length, wave = (amp: number): ((f: number) => number) => {
    const c = Array.from({ length: 6 }, (_, k) => [k + 2, r() * 2 * Math.PI, (0.5 + r()) / 2.5] as const)
    return (f) => amp * c.reduce((a, [k, p, w]) => a + w * Math.sin(2 * Math.PI * k * f + p), 0)
  }
  const pace = wave(0.022), off = wave(0.45), step = (i: number) => base.t[i]! - base.t[i - 1]!
  const raw = [0], by = [1]
  for (let i = 1; i < n; i++) { by.push(1 + pace(i / (n - 1))); raw.push(raw[i - 1]! + step(i) * by[i]!) }
  const k = lapTimeS / raw[n - 1]!, slow = by.map((b) => b * k)
  const c = { dist: base.t.map((_, i) => (i * base.lengthM) / (n - 1)), t: raw.map((t) => t * k), speed: base.speed.map((v, i) => v / slow[i]!), x: [] as number[], y: [] as number[] }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = base.x[b]! - base.x[a]!, dy = base.y[b]! - base.y[a]!, l = Math.hypot(dx, dy) || 1, o = off(i / (n - 1))
    c.x.push(base.x[i]! - (dy / l) * o)
    c.y.push(base.y[i]! + (dx / l) * o)
  }
  const trace = makeTrace(c, lapTimeS), whole = makeTrace(c, lapTimeS, TELEMETRY_N), g = base.g && base.t.length === TELEMETRY_N ? base.g : null
  if (!trace || !whole) return null
  const turned = (v: number[]) => v.map((x, i) => Math.round((x / slow[i]! ** 2) * 100) / 100)
  return { trace, telemetry: { ...whole, ...(g ? { g: { across: turned(g.across), along: turned(g.along), source: g.source } } : {}) } }
}

export async function driveFor(k: KeptDuel, rival: string, n: number): Promise<LapPost | null> {
  const r = await reader(), them = r.person(rival), d = rng(seedOf(`${k.id}#${n}`))
  if (!them) return null
  const there = r.posts.filter((p) => ranked(p) && p.track.id === k.trackId && p.vehicleClass === k.vehicleClass && (!k.conditions || p.conditions === k.conditions)).sort((a, b) => a.lapTimeS - b.lapTimeS)
  const own = there.find((p) => p.author.id === rival), base = own ?? there.find((p) => p.author.id === r.id) ?? there[Math.floor(d() * there.length)]
  if (!base) return null
  // The first is a warm-up more often than not; the one halfway is meant.
  const lapTimeS = Math.round(base.lapTimeS * (n ? 0.991 + 0.008 * d() : 0.997 + 0.012 * d()) * 1000) / 1000, lap = again(await api.telemetry(base.id), lapTimeS, d)
  if (!lap) return null
  const key = `${k.id}-lap${n}`, as = new LocalApi(0, undefined, them.handle, false)
  return as.share({ key: key.length < 8 ? `${key}-duel` : key, track: { id: k.trackId }, lapTimeS, ...lap, vehicleClass: k.vehicleClass, conditions: base.conditions, caption: n ? 'One more for the duel.' : 'Out for the duel.', visibility: 'public' })
}
