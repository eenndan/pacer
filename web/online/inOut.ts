// Stands in for src/social/inOut.ts in the online build: laps and their files are the server's (`importPost`, `remove`). Here is only what a page asks of a file.
import type { LapPost, SharedLap } from '../src/social/contracts'
import { sweepTalks } from '../src/talk/keep'
import { api } from './api'
import { lapsOf, reader } from './reader'

/** The same lap by its line and its clock, whatever day it was sent: one's own, or this very driver's, shared here or out of a file. */
export async function known(_: unknown, lap: SharedLap): Promise<LapPost | null> {
  const r = await reader({ handle: lap.author.handle }), file = `f:${lap.author.handle}:${lap.author.name}`
  const like = r.posts.filter((p) => p.lapTimeS === lap.lapTimeS && (p.author.id === r.id || p.author.id === file)), whole = await lapsOf(like.map((p) => p.id))
  const same = like.filter((p) => whole.get(p.id)?.trace.t.join() === lap.trace.t.join()), it = same.find((p) => p.author.id === r.id) ?? same[0]
  return it ? api.post(it.id) : null
}
/** Of what a closed page left in this browser there is only what was recorded and never sent. */
export async function sweep(): Promise<number> { await sweepTalks().catch((e: unknown) => console.warn('[talk]', e)); return 0 }
