// How the sample drivers answer what the reader wrote under a lap (WEB-219), as threads.ts does it. Fetched once somebody has written something.
import type { Comment, LapPost, User } from '../../social/contracts'
import { rng } from '../../social/synthetic'
import { kmh, lift, seedOf, slowest } from './threads'

const SEC = 1000
export interface Wrote { id: string; postId: string; text: string; createdAt: number; atM?: number; replyTo?: string }
const ASKS = /\?|\b(why|how|where|what|when)\b/i

/** A sample driver answers what `me` wrote, 20 to 120 s after it: the lap's driver, whoever is named or was answered; once a comment, and twice a thread at most. */
export function answersTo(wrote: readonly Wrote[], laps: ReadonlyMap<string, LapPost>, before: readonly Comment[], sample: readonly LapPost[], users: readonly User[]): Comment[] {
  const out: Comment[] = [], said = new Map(before.map((c) => [c.id, c])), inThread = new Map<string, number>()
  for (const c of [...wrote].sort((a, b) => a.createdAt - b.createdAt)) {
    const p = laps.get(c.postId)
    if (!p) continue
    const top = c.replyTo ?? c.id, r = rng(seedOf(`answer ${c.id}`)), n = inThread.get(top) ?? 0
    if (n >= 2) continue
    const named = users.find((u) => new RegExp(`(^|[^\\w@.])@${u.handle}(?!\\w)`, 'i').test(c.text)), theirs = users.some((u) => u.id === p.author.id)
    const there = sample.filter((q) => q.track.id === p.track.id), other = there.length ? there[Math.floor(r() * there.length)]!.author : users[Math.floor(r() * users.length)]
    const thread = c.replyTo ? said.get(c.replyTo)?.author : undefined, who = named ?? (thread && users.find((u) => u.id === thread.id)) ?? (c.replyTo ? undefined : theirs ? p.author : other)
    if (!who) continue
    inThread.set(top, n + 1)
    out.push({ id: `~a.${c.id}`, postId: c.postId, author: who, createdAt: c.createdAt + Math.round((20 + 100 * r()) * SEC), replyTo: top, text: answer(c, said.get(top)?.atM ?? c.atM, p, who, there, r) })
  }
  return out
}
function answer(c: Wrote, atM: number | undefined, p: LapPost, who: User, there: readonly LapPost[], r: () => number): string {
  const pick = (all: string[]) => all[Math.floor(r() * all.length)]!
  // The answerer's own quickest lap there: what they can speak of.
  const own = p.author.id === who.id ? p : there.filter((q) => q.author.id === who.id).sort((a, b) => a.lapTimeS - b.lapTimeS)[0]
  if (atM === undefined || !own?.trace) return ASKS.test(c.text) ? pick(['Good question. Pin it to a corner and I can be more exact.', own ? `I have a ${own.lapTimeS.toFixed(3)} here. Which corner do you mean?` : 'Which corner do you mean?'])
    : pick(['Thanks! See you out there.', 'Cheers. Still time left in it.', 'Appreciated. Yours next?'])
  const t = own.trace, f = Math.min(1, atM / p.track.lengthM), at = Math.round(f * (t.speed.length - 1)), i = slowest(t, at), mine = p.id === own.id ? '' : 'On my lap '
  const v = kmh(t.speed[i]!), d = lift(t, i), low = (s: string) => (mine ? mine + s : s[0]!.toUpperCase() + s.slice(1))
  return ASKS.test(c.text)
    ? d >= 8 ? pick([low(`the speed falls for ${d} m before this, down to ${v} km/h. After that it is all patience.`), low(`it is ${v} km/h at the slowest around here, and I start to slow ${d} m earlier.`)]) : low(`it never drops under ${v} km/h around here. I try not to lift at all.`)
    : pick([`Thanks. ${low(`it is ${v} km/h at the slowest around here.`)}`, `You noticed! ${low(`it is ${v} km/h at the slowest around here, and it felt slower.`)}`])
}
