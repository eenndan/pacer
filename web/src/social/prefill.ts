// What the share sheet starts from (WEB-131), so that one press is enough: from the user's own laps, and nothing else. Pure, no
// DOM; check.mjs holds it. The caption is only offered. It says what was measured: this lap, and the best of the last recording
// shared at the track, held against each other only where class and conditions are the same (a wet lap says nothing of a dry
// one), and never against a lap that whoever reads the caption may not see.

import { kmh, lapTime, U } from '../app/format'
import type { Conditions, LapPost, LapTrace, Track, VehicleClass, Visibility } from './contracts'
import { trackLike } from './sameTrack'
import { LEVEL_MS } from './strive'

const WIDTH: Record<Visibility, number> = { private: 0, followers: 1, public: 2 }
/** Who sees it: as last chosen, but never more people than the setting on Me says. */
export const audience = (setting: Visibility, last?: Visibility): Visibility => (last && WIDTH[last] < WIDTH[setting] ? last : setting)

export const newest = (laps: readonly LapPost[]): LapPost | undefined => laps.reduce<LapPost | undefined>((a, b) => (!a || b.createdAt > a.createdAt ? b : a), undefined)

/** The track that has this lap's line, from the same start and the same way round, whatever it is called. */
export const trackOfLine = (t: LapTrace, all: readonly Track[]): Track | undefined =>
  trackLike({ name: '', lengthM: t.lengthM, outline: t.x.slice(0, -1).map((x, i) => [x, t.y[i]!]) }, all)

export interface Said { lapTimeS: number; maxSpeed: number; /** How many laps go with it; 0: it goes alone. */ laps: number; vehicleClass: VehicleClass; conditions: Conditions; visibility: Visibility }
/** `mine`: my laps at the track; `from`: the recording each was shared from, where it is known; `here`: the open one. */
export function captionOf(s: Said, mine: readonly LapPost[], from: ReadonlyMap<string, string>, here: string): string {
  const told = `${s.laps > 1 ? `${s.laps} laps, the best ` : ''}${lapTime(s.lapTimeS)}`
  const before = mine.filter((p) => from.get(p.id) !== here), last = newest(before), day = last && from.get(last.id)
  const then = before.filter((p) => p === last || (day && from.get(p.id) === day))
    .filter((p) => p.vehicleClass === s.vehicleClass && p.conditions === s.conditions && WIDTH[p.visibility] >= WIDTH[s.visibility])
  if (!then.length) return `${told}, top speed ${kmh(s.maxSpeed)} ${U.speed}`
  const d = Math.round((s.lapTimeS - Math.min(...then.map((p) => p.lapTimeS))) * 1000)
  return `${told}, ${Math.abs(d) < LEVEL_MS ? 'level with' : `${(Math.abs(d) / 1000).toFixed(1)} s ${d < 0 ? 'quicker' : 'slower'} than`} last time here`
}
