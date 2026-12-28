// The quickest lap since an advice (SRV-97.11): of those its reader may see, a follower's among them, in the class and weather of the lap it was about, and driven after it where the day is known. The server's own
// (`after`) is counted from the first answer and of public laps alone: of a second advice it said that nobody had driven since. Pure.
import type { ProgressLap, TrackProgress } from '../social/contracts'

export function sinceOf(all: readonly TrackProgress[], lap: { id: string; track: { id: string }; vehicleClass: string; conditions: string }, at: number): ProgressLap | null {
  const from = new Date(at - 432e5).toISOString().slice(0, 10)
  return (all.find((t) => t.track.id === lap.track.id && t.vehicleClass === lap.vehicleClass)?.laps ?? []).filter((l) => l.id !== lap.id && l.conditions === lap.conditions && l.createdAt > at && (!l.droveOn || l.droveOn >= from)).sort((a, b) => a.lapTimeS - b.lapTimeS || a.createdAt - b.createdAt)[0] ?? null
}
