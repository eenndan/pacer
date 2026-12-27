// Where a talk from the studio goes (WEB-268): posted, sent in a message, or kept. Laps of a recording that are in no post yet are asked about
// first, once, and are laps of one's own from then on; what is drawn on them goes by their new names.
import { postAnalysis } from '../community/api/analyses'
import { asMe } from '../community/asMe'
import { composeHref, spokenAnswer } from '../analyses/compose'
import { compared } from '../analyses/compared'
import { titleOf } from '../analyses/model'
import { askCompare } from '../compare/ask'
import type { Slot } from '../compare/store'
import { telemetryFor } from '../compare/storeLaps'
import { renamed } from '../friends/letter'
import { and, friendsIn } from '../friends/names'
import type { IconName } from '../kit/Icon'
import { toast } from '../kit/toast'
import { api } from '../social/api'
import type { Pair } from '../analyses/usePair'
import type { Track } from '../social/contracts'
import { requestKey } from '../social/kept'
import { to } from '../social/routes'
import type { Talk } from './clock'
import { putDraft } from './keep'

export interface Made { talk: Talk; sound?: Blob; /** a, then b, the lap to learn from; the names the studio has for them. */ slots: readonly [Slot, Slot]; /** The further laps on the table it was made at. */ more?: string[]; /** And the seat of the first of the two among them (SRV-104). */ seat?: number; outline: Track['outline'] }
export const idsOf = (m: Made): { a: string; b: string } => ({ a: m.slots[0].key, b: m.slots[1].key })
/** Its two laps for the player, while one of them is in no post. */
export const givenOf = (m: Made): (() => Promise<Omit<Pair, 'sides'>>) | undefined => (m.slots.some((x) => x.local) ? async () => {
  const [a, b] = m.slots, [la, lb] = await Promise.all([telemetryFor(a), telemetryFor(b)])
  return { a: a.post, b: b.post, track: undefined, cmp: await askCompare({ laps: [lb, la], ref: 0, outline: m.outline }) }
} : undefined)

/** The same over laps that have a post. `others`: somebody else is to see it, so who may see the laps is asked. Null: closed without an answer. */
export async function shared(m: Made, others: boolean): Promise<Made | null> {
  if (!m.slots.some((x) => x.local)) return m
  const posts = await import('../friends/SendFriend').then((f) => f.keepSlots(m.slots, others))
  if (!posts) return null
  const names = new Map(m.slots.map((x, i) => [x.key, posts[i]!.id])), ink = m.talk.ink && renamed(m.talk.ink, (id) => names.get(id)), [a, b] = posts.map((post): Slot => ({ key: post.id, post, tele: null }))
  return { ...m, slots: [a!, b!], talk: { ...m.talk, ...(ink ? { ink } : {}) } }
}

const keeping = requestKey()
export type Way = 'post' | 'send' | 'keep' | 'file'
export interface WayOut { way: Way; icon: IconName; title: string; line: string }
/** Where it can go, each a button on the recorder (WEB-334): the last is the one most want. A friend's lap: they read no messages here, and a file reaches
 *  them (WEB-287). */
export function waysOf(m: Made): WayOut[] {
  const laps = m.slots.map((x) => x.post), friends = friendsIn(laps), keep: WayOut = { way: 'keep', icon: 'lock-simple', title: 'Keep it', line: 'Only you see it, among your comparisons' }
  return friends.length ? [keep, { way: 'post', icon: 'chart-line', title: 'Add notes', line: 'Then send it, or keep it' }, { way: 'file', icon: 'file-arrow-up', title: `Send to ${and(friends.map((u) => u.name))}`, line: 'A file, which you send yourself' }]
    // Two laps of my own (WEB-345): a friend of flesh and blood gets a file, and nobody here is asked to see them for it.
    : laps.every((p) => p.mine) ? [keep, { way: 'post', icon: 'chart-line', title: 'Add notes', line: 'Then send it, post it or keep it' }, { way: 'file', icon: 'file-arrow-up', title: 'Send to a friend', line: 'A file, which you send yourself' }]
    : [keep, { way: 'post', icon: 'chart-line', title: 'Post it', line: 'With a title and notes' }, { way: 'send', icon: 'paper-plane-tilt', title: 'Send', line: 'In a message, to one driver or several' }]
}
/** True: it is where it goes, and the recorder may close. What fails is thrown. */
export async function goWay(way: Way, m: Made, from: HTMLElement | null): Promise<boolean> {
  const ids = idsOf(m), sound = m.sound ? { sound: m.sound } : {}, table = m.more?.length ? { more: m.more, ...(m.seat ? { seat: m.seat } : {}) } : {}
  if (way === 'post') {
    location.hash = composeHref({ ...ids, ...table, ...spokenAnswer(ids.a, ids.b), talk: await putDraft({ talk: m.talk, ...ids, ...(m.sound ? { bytes: m.sound } : {}) }) })
    return true
  }
  if (way === 'send') return import('../messages/SendTo').then((s) => s.openSendTo({ kind: 'compare', ...ids, ...table }, { talk: m.talk, ...sound }))
  if (way === 'file') return import('../friends/SendFriend').then((s) => s.sendWhat(from, { kind: 'compare', ...ids }, { talk: m.talk, ...sound }))
  let done = false
  await asMe(from, async () => {
    const [a, b] = await Promise.all([api.post(ids.a), api.post(ids.b)]), { cmp } = await compared(a, b)
    const x = await postAnalysis({ key: keeping.of([ids, m.talk]), ...ids, ...table, title: titleOf(cmp, b.track.name), notes: [], visibility: 'private', talk: m.talk, ...sound })
    keeping.forget()
    done = true
    toast('Kept. Only you see it.', { action: { label: 'Open', run: () => { location.hash = to.analysis(x.id) } } })
  })
  return done
}
