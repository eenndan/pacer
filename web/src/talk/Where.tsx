// Where a talk from the studio goes (WEB-268): posted, sent in a message, or kept. Laps of a recording that are in no post yet are asked about
// first, once, and are laps of one's own from then on; what is drawn on them goes by their new names.
import { postAnalysis } from '../community/api/analyses'
import { asMe } from '../community/asMe'
import { composeHref } from '../analyses/compose'
import { compared } from '../analyses/compared'
import { titleOf } from '../analyses/model'
import { askCompare } from '../compare/ask'
import type { Slot } from '../compare/store'
import { telemetryFor } from '../compare/storeLaps'
import { renamed } from '../friends/letter'
import { and, friendsIn } from '../friends/names'
import { Icon } from '../kit/Icon'
import { SheetRow, openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { api } from '../social/api'
import type { Pair } from '../analyses/usePair'
import type { Track } from '../social/contracts'
import { to } from '../social/routes'
import { clockOf, type Talk } from './clock'
import { putDraft } from './keep'

export interface Made { talk: Talk; sound?: Blob; /** a, then b, the lap to learn from; the names the studio has for them. */ slots: readonly [Slot, Slot]; outline: Track['outline'] }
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

export type Way = 'post' | 'send' | 'keep' | 'file'
/** Null: none yet. */
export async function askWay(m: Made): Promise<Way | null> {
  // A friend's lap: they read no messages here, and a file reaches them (WEB-287).
  let way: Way | null = null
  const friends = friendsIn(m.slots.map((x) => x.post))
  await openSheet({ title: `Your talk, ${clockOf(m.talk.ms)}` }, (close) => {
    const row = (w: Way, icon: 'file-arrow-up' | 'chart-line' | 'paper-plane-tilt' | 'lock-simple', title: string, line: string) => <SheetRow icon={<Icon name={icon} />} title={title} line={line} onClick={() => { way = w; close() }} />
    return <>{friends.length ? row('post', 'chart-line', 'Add notes to it', 'Then send it, or keep it') : row('post', 'chart-line', 'Post it', 'With a title and notes')}{friends.length ? row('file', 'file-arrow-up', `Send to ${and(friends.map((u) => u.name))}`, 'A file, which you send yourself') : row('send', 'paper-plane-tilt', 'Send in a message', 'To one driver or several')}{row('keep', 'lock-simple', 'Keep it', 'Only you see it, among your comparisons')}</>
  })
  return way
}
/** True: it is where it goes, and the recorder may close. What fails is thrown. */
export async function goWay(way: Way, m: Made, from: HTMLElement | null): Promise<boolean> {
  const ids = idsOf(m), sound = m.sound ? { sound: m.sound } : {}
  if (way === 'post') {
    location.hash = composeHref({ ...ids, talk: await putDraft({ talk: m.talk, ...ids, ...(m.sound ? { bytes: m.sound } : {}) }) })
    return true
  }
  if (way === 'send') return import('../messages/SendTo').then((s) => s.openSendTo({ kind: 'compare', ...ids }, { talk: m.talk, ...sound }))
  if (way === 'file') return import('../friends/SendFriend').then((s) => s.sendWhat(from, { kind: 'compare', ...ids }, { talk: m.talk, ...sound }))
  let done = false
  await asMe(from, async () => {
    const [a, b] = await Promise.all([api.post(ids.a), api.post(ids.b)]), { cmp } = await compared(a, b)
    const x = await postAnalysis({ ...ids, title: titleOf(cmp, b.track.name), notes: [], visibility: 'private', talk: m.talk, ...sound })
    done = true
    toast('Kept. Only you see it.', { action: { label: 'Open', run: () => { location.hash = to.analysis(x.id) } } })
  })
  return done
}
