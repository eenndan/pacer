// Duels between sample drivers, over laps they did share, and one asked of the user. Who won is counted from the laps (api/duels.ts), not said here.
import type { VehicleClass } from '../../social/contracts'
import { DAY, HOUR, MIN, boards, dice, round, type Moment, type Scene } from '../scenes'
import type { DuelFormat } from '../types'

export interface SampleDuel { from: string; to: string; trackId: string; vehicleClass: VehicleClass; format: DuelFormat; startsAt?: number; endsAt: number }
export const duelsScene: Scene<SampleDuel> = (w) => {
  const out: Moment<SampleDuel>[] = [], rows = [...boards(w.laps)].sort(([a], [b]) => (a < b ? -1 : 1))
  // Two drivers whose best laps there lie close together: over by now, or still on. Which ones does not hang on the date.
  for (const [key, row] of rows) {
    const [trackId, vehicleClass] = key.split('|') as [string, VehicleClass], d = dice(`duel ${key}`)
    const two = row.slice(0, 3).flatMap((b, i, all) => all.slice(i + 1).map((a) => [a, b] as const)).find(([a, b]) => Math.abs(a.createdAt - b.createdAt) < 13 * DAY)
    if (!two || out.length === 4) continue
    const [a, b] = two, startsAt = Math.min(a.createdAt, b.createdAt) - d.int(3, 12) * HOUR, endsAt = startsAt + 14 * DAY
    out.push({ id: `du-${a.id}-${b.id}`, by: a.author.id, with: [b.author.id], at: startsAt - 2 * HOUR, it: { from: a.author.id, to: b.author.id, trackId, vehicleClass, format: out.length % 3 === 2 ? 'corners' : 'best', startsAt, endsAt } })
  }
  // One that is on, whatever the date; whether either has driven yet is up to the laps.
  if (rows.length) {
    const { at, n } = round(w.now, 14 * DAY, 3 * DAY), d = dice(`duel on ${n}`), [key, row] = d.pick(rows.filter(([, r]) => r.length > 1)) ?? [], [a, b] = d.some(row ?? [], 2)
    if (key && a && b) { const [trackId, vehicleClass] = key.split('|') as [string, VehicleClass]; out.push({ id: `du-on-${n}`, by: a.author.id, with: [b.author.id], at, it: { from: a.author.id, to: b.author.id, trackId, vehicleClass, format: 'best', startsAt: at + HOUR, endsAt: at + 14 * DAY } }) }
  }
  // Asked of the user: at the track of their last lap by the next quicker driver there, or by whoever holds a record.
  if (w.me) {
    const mine = w.mine[0], row = mine ? boards(w.laps).get(`${mine.track.id}|${mine.vehicleClass}`) : rows.find(([k]) => k.endsWith('|Rental'))?.[1], by = mine ? row?.filter((p) => p.lapTimeS < mine.lapTimeS).pop() ?? row?.[0] : row?.[1] ?? row?.[0], at = w.since + 3 * MIN
    if (by) out.push({ id: 'du-ask', by: by.author.id, at, it: { from: by.author.id, to: w.me.id, trackId: by.track.id, vehicleClass: by.vehicleClass, format: 'best', endsAt: at + 7 * DAY } })
  }
  return out
}
