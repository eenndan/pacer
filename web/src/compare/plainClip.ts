// A film of both, to send (SRV-104.44): a lap with GPS and a film that somebody lined up with it by hand, by the clip maker of two laps (cards/DuoClip.tsx). What it says of the second is its time from
// Start to Finish and what that may be off by; between the marks nothing is known, so no gap runs along, and no speed.
import type { DuoOf } from '../cards/DuoClip'
import type { LapTelemetry, Track } from '../social/contracts'
import { askCompare } from './ask'
import type { Took } from './plain'
import { type PlainMark, timeAt } from './plain'
import type { Part } from './plainParts'
import type { Slot } from './store'

export interface Lined { slot: Slot; /** The lap's own name in the clip. */ tele: LapTelemetry; outline: Track['outline']; marks: readonly PlainMark[]; took: Took; files: readonly Part[]; from: readonly number[]; size: readonly [number, number]; turn: number; name: string }
export async function clipOf(q: Lined): Promise<DuoOf> {
  const { slot, tele, marks, took, files, from } = q, n = tele.t.length, at = tele.t.map((_, i) => timeAt(tele.t, marks, i / (n - 1))!)
  let k = 0
  while (k < files.length - 1 && at[0]! >= from[k + 1]! - 1e-6) k++
  // The file the lap begins in, and the next where it runs over.
  const begins = from[k]!, use = files.slice(k, k + 2).filter((_, i) => !i || at[n - 1]! > from[k + 1]!), t = at.map((s) => s - begins)
  const other: LapTelemetry = { ...tele, t: at.map((s) => s - at[0]!), speed: [...tele.speed] }, { media: _, ...post } = slot.post, starts = use[0]!.frames?.starts, fps = starts && starts.length > 1 ? (starts.length - 1) / (starts[starts.length - 1]! - starts[0]!) : undefined
  const second: Slot = { key: 'by-hand', local: true, tele: other, post: { ...post, id: 'by-hand', mine: true, caption: q.name, lapTimeS: took.s, trace: other, author: { ...post.author, id: 'by-hand', name: q.name, avatarSeed: 7 } } }
  const answer = await askCompare({ laps: [tele, other], ref: 0, outline: q.outline }), pieces = use.map((p, i) => ({ url: URL.createObjectURL(p.file), startS: i ? use[0]!.len : 0 }))   // once nothing can go wrong: they are let go of with the clip
  const cs = Math.round(took.s * 100), [w, h] = q.turn % 2 ? [q.size[1], q.size[0]] : q.size
  const is = Math.abs(took.d) <= took.off ? 'level' as const : took.d < 0 ? 'ahead' as const : 'behind' as const
  return {
    slots: [slot, second], at: [0, 1], answer, part: null,
    hand: { turn: q.turn * 90, name: q.name, to: slot.post.mine ? '' : slot.post.author.name, took: `~${Math.floor(cs / 6000)}:${((cs % 6000) / 100).toFixed(2).padStart(5, '0')}`, told: { d: took.d, is, text: `${took.d < 0 ? '−' : '+'}${Math.abs(took.d).toFixed(2)}`, first: is === 'level' ? null : is === 'ahead' ? 1 : 0 },
      says: `${q.name}’s time was taken by hand, right to ${took.off.toFixed(2)} s`,
      race: tele.t.map((s) => t[0]! + s),
      film: { pieces, chapters: use.map((p, i) => ({ file: p.file, mediaStartS: i ? use[0]!.len : 0, durationS: i || use.length < 2 ? Infinity : p.len })), width: w, height: h, ...(fps ? { fps } : {}), t, close: () => pieces.forEach((p) => URL.revokeObjectURL(p.url)) } },
  }
}
