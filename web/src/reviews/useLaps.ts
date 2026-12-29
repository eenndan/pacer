// The two laps of a review, set place by place (WEB-220): what the player, the map and the notes read. One answer for all three (compare/ask.ts).
import { useEffect, useState } from 'preact/hooks'
import { askCompare } from '../compare/ask'
import type { Mark, PlayerSide } from '../compare/ComparePlayer'
import { againstOf, nameOf } from '../compare/names'
import type { CompareAnswer } from '../compare/types'
import { api } from '../social/api'
import { FPS } from '../social/clipSync'
import type { LapPost, LapTelemetry } from '../social/contracts'
import { outlineOf } from '../community/reader'
import { comparedOf, type CornerRow } from '../social/learn'
import { warped } from '../social/maths'
import { lineOf } from '../social/ui'

export interface Laps { lap: LapPost; vs: LapPost | null; answer: CompareAnswer; a: PlayerSide; b: PlayerSide | null; marks: Mark[]; /** `a` is the lap reviewed: dMs above 0 is its loss. */ rows: CornerRow[]; lengthM: number }
const sideOf = (p: LapPost, x: { lap: LapTelemetry; warp: number[] }, other = false): PlayerSide => {
  const v = p.media?.video
  return { name: other ? (p.mine ? 'Your other lap' : 'Their other lap') : nameOf(p), t: x.lap.t, speed: x.lap.speed, clip: v ? { id: p.id, name: p.author.name, url: v.url, poster: p.media!.posterUrl ?? undefined, width: v.width, height: v.height, fps: v.fps ?? FPS, t: warped(v.t, x.warp) } : null }
}
async function load(id: string, vsId: string | null): Promise<Laps> {
  const [lap, vs, la, lb] = await Promise.all([api.post(id), vsId ? api.post(vsId) : null, api.telemetry(id), vsId ? api.telemetry(vsId) : null]), outline = await outlineOf(lap.track.id)
  const answer = await askCompare({ laps: lb ? [la, lb] : [la], ref: 0, outline })
  return { lap, vs, answer, a: sideOf(lap, answer.laps[0]!), b: vs ? sideOf(vs, answer.laps[1]!, vs.author.id === lap.author.id) : null, rows: comparedOf(answer, vs ? 1 : 0).compared.rows, lengthM: lap.trace.lengthM,
    marks: answer.corners.map((c) => ({ name: `C${c.n}`, at: c.apex, from: c.enter, to: c.exit })) }
}
/** Of the lap alone, while the two are read, or where they cannot be: no corner of it is known (SRV-97.28). */
export const bareOf = (lap: LapPost): Laps => ({ lap, vs: null, rows: [], lengthM: lap.trace.lengthM } as unknown as Laps)
/** `vsId` undefined: it is still looked for which one. */
export function useLaps(id: string, vsId: string | null | undefined): { laps: Laps | null; error: string | null } {
  const [s, set] = useState<{ laps: Laps | null; error: string | null }>({ laps: null, error: null })
  useEffect(() => {
    let on = true
    set({ laps: null, error: null })
    if (vsId === undefined) return
    load(id, vsId).then((laps) => { if (on) set({ laps, error: null }) }, (e) => { if (on) set({ laps: null, error: lineOf(e) }) })
    return () => { on = false }
  }, [id, vsId])
  return s
}
/** My quickest lap there that others may see, of the class asked about first: what an answer is measured by where no other lap was given. */
export const myBest = async (lap: LapPost): Promise<LapPost | null> => (await api.myLaps(lap.track.id)).filter((p) => p.id !== lap.id && p.visibility !== 'private').sort((a, b) => Number(b.vehicleClass === lap.vehicleClass) - Number(a.vehicleClass === lap.vehicleClass) || a.lapTimeS - b.lapTimeS)[0] ?? null
export const whoOf = (l: Laps): string => (l.vs ? againstOf(l.lap, l.vs) : '')
/** The corner a place is in, or the nearest before or after it. */
export const cornerAt = (l: Laps, f: number): CornerRow | undefined => l.rows.find((r) => f >= r.enter && f <= r.exit)
export const nearest = (l: Laps, f: number): CornerRow | undefined => [...l.rows].sort((p, q) => Math.min(Math.abs(p.enter - f), Math.abs(p.apex - f), Math.abs(p.exit - f)) - Math.min(Math.abs(q.enter - f), Math.abs(q.apex - f), Math.abs(q.exit - f)))[0]
