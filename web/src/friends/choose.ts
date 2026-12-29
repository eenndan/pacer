// What a lap can be held against when nobody else has one there (WEB-229): my own best, the best before it, my usual lap, another day, a friend's
// lap. Each is a lap that was driven; nothing is made up, and what there is not is not offered.
import { LANG } from '../kit/lang'
import { median } from './median'
import { otherSays } from './otherDay'
import { fits, fromPost, librarySlots, openSlots, slotOf, sourceOf } from '../compare/storeLaps'
import type { Slot } from '../compare/store'
import { boardNear } from '../boards/places'
import { api } from '../social/api'
import type { LapPost } from '../social/contracts'
import { sourcesOf } from '../social/mine'
import { bestOfEach, friendLaps } from './letters'

export type ChoiceKind = 'best' | 'second' | 'previous' | 'usual' | 'day' | 'friend'
export interface Choice { kind: ChoiceKind; slot: Slot; title: string; line: string }

const ms = (x: { post: LapPost }): number => Math.round(x.post.lapTimeS * 1000)
/** The laps of the recording this lap is out of, as slots; by the recording's name in addresses, which holds after a reload. */
async function around(x: Slot): Promise<{ laps: { n: number; timeS: number }[]; name: (n: number) => string; n: number; /** When the recording began, by its GPS; 0: it does not say. */ wall: number } | null> {
  let key = x.key
  if (!x.local) {
    const token = (await sourcesOf([x.key])).get(x.key)
    if (!token) return null
    const { kept } = await import('../social/libraryWork'), k = (await kept()).find((r) => r.token === token), one = k?.rec.fastestN ?? null
    if (one === null) return null
    key = `rec:${token}.${one}`
  }
  const from = await sourceOf(key)
  if (!from) return null
  const n = x.local ? from.lap.n : from.s.laps.find((l) => Math.round(l.timeS * 1000) === ms(x))?.n ?? 0, head = key.startsWith('open-') ? 'open-' : `${key.slice(0, key.lastIndexOf('.'))}.`
  // A best or a usual lap is a clean one, as on the recording's own page.
  const timed = from.s.laps.filter((l) => l.valid), clean = timed.filter((l) => l.clean)
  return { laps: (clean.length > 2 ? clean : timed).map((l) => ({ n: l.n, timeS: l.timeS })), name: (k) => `${head}${k}`, n, wall: from.s.stats?.report?.wall ?? 0 }
}

export async function choicesFor(x: Slot): Promise<Choice[]> {
  const track = x.post.track.id, [mine, open, library, friends, here] = await Promise.all([track ? api.myLaps(track).catch(() => []) : [], openSlots().then((o) => o.slots.filter((s) => s.post.mine), () => []), librarySlots().catch(() => []), friendLaps(track || undefined).catch(() => []), around(x).catch(() => null)])
  const out: Choice[] = [], took = new Set([ms(x)])
  const add = (kind: ChoiceKind, slot: Slot | null | undefined, title: string, line: string): void => {
    // A lap shared from a recording is there twice: once is enough.
    if (!slot || slot.key === x.key || (slot.post.mine && took.has(ms(slot))) || fits(x, slot) !== null) return
    if (slot.post.mine) took.add(ms(slot))
    out.push({ kind, slot, title, line })
  }
  for (const p of bestOfEach(friends).slice(0, 4)) add('friend', fromPost(p), p.author.name, 'From a file')
  // The open recording's laps have the hour it was opened; when they were driven, its GPS says.
  const at = here?.wall || x.post.createdAt
  const own = [...mine.map(fromPost), ...library, ...open.slice(0, 1)].filter((s) => fits(x, s) === null).sort((a, b) => ms(a) - ms(b))
  if (own[0] && ms(own[0]) < ms(x)) add('best', own[0], 'My best', own[0].local ? 'From my recordings' : 'Shared')
  if (here) {
    // SRV-100: where it is the day's best, the one next to it is what one asks for first (two of two).
    const next = [...here.laps].sort((a, b) => a.timeS - b.timeS).find((l) => l.n !== here.n && Math.round(l.timeS * 1000) >= ms(x))
    if (next && here.laps.every((l) => Math.round(l.timeS * 1000) >= ms(x))) add('second', await slotOf(here.name(next.n)), here.laps.every((l) => l.n !== here.n) ? 'My best clean lap' : own[0] && ms(own[0]) < ms(x) ? 'Second best of the day' : 'My second best', `Lap ${next.n}, same day`)
    // The best there was before this lap was driven, if it was one; and the middle one of the day.
    const before = here.laps.filter((l) => l.n < here.n).sort((a, b) => a.timeS - b.timeS)[0], mid = median(here.laps)
    const days = library.filter((s) => s.post.createdAt < at).sort((a, b) => ms(a) - ms(b))[0]
    if (days && !days.key.startsWith(here.name(0).slice(0, -1))) add('previous', days, 'My best before', otherSays(days.post.createdAt, at).before)
    if (before) add('previous', await slotOf(here.name(before.n)), out.some((c) => c.kind === 'previous') ? 'The best until then' : 'My best before', `Lap ${before.n}, same day`)
    if (mid) add('usual', await slotOf(here.name(mid.n)), 'My usual lap', `Lap ${mid.n}, the middle one of ${here.laps.length}`)
  }
  for (const s of library.sort((a, b) => b.post.createdAt - a.post.createdAt).slice(0, 3)) add('day', s, otherSays(s.post.createdAt, at).title, new Intl.DateTimeFormat(LANG, { day: 'numeric', month: 'short', year: 'numeric' }).format(s.post.createdAt))
  return out
}
/** The reader's lap there is most to say about: of the open recording, else the last one kept, else the last shared. */
export async function myLatest(): Promise<Slot | null> {
  const open = (await openSlots().catch(() => ({ slots: [] as Slot[] }))).slots[0]
  if (open?.post.mine) return open
  const last = (await librarySlots().catch(() => [])).sort((a, b) => b.post.createdAt - a.post.createdAt)[0]
  if (last) return last
  const me = await api.me(), laps = me ? (await api.userLaps(me.handle).catch(() => ({ items: [] as LapPost[] }))).items : []
  return laps[0] ? fromPost(laps[0]) : null
}
/** Whether anybody else's lap ranks where this one was driven. */
export const alone = async (x: Slot): Promise<boolean> => !x.post.track.id || !(await boardNear(x.post.track.id, {}, { first: 2 }).then((b) => b.rows, () => [])).some((e) => !e.post.mine)
