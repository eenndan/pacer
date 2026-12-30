// The dot on the navigation's Activity (WEB-105), set from the pages' chunk: the navigation itself knows nothing
// of it, and it is asked for once a page is up and nothing else is waiting.

import { rested } from '../kit/soon'
import { onKept } from '../community/store'
import { api } from './api'
import { over } from '../days/when'
import type { ActivityItem } from './contracts'
import { awayUntil, isQuiet, quiet } from './shelves'
import { isLater } from './sampleEpoch'

let waits = 0, count = 0
/** So many wait for the reader's answer: a mark on the bell that stays when the number goes (SRV-99). It is no number: they were told of it once. */
export function showWaits(n: number): void { waits = awayUntil() ? 0 : n; showUnread(count) }
export function showUnread(n: number): void {
  count = n
  for (const a of document.querySelectorAll<HTMLElement>('#nav .activity, #topbar .activity')) {
    a.classList.toggle('new', n > 0)
    a.classList.toggle('waits', waits > 0)
    a.dataset.n = n > 99 ? '99+' : String(n)
    if (n || waits) a.setAttribute('aria-label', `Activity${n ? `, ${n} new` : ''}${waits ? `, ${waits} waiting for your answer` : ''}`)
    else a.removeAttribute('aria-label')
  }
}
/** The same for Messages (WEB-220). */
function showMessages(n: number): void {
  for (const a of document.querySelectorAll<HTMLElement>('#nav .messages, #topbar .messages')) {
    a.classList.toggle('new', n > 0)
    a.dataset.n = n > 99 ? '99+' : String(n)
    if (n) a.setAttribute('aria-label', `Messages, ${n} unread`)
    else a.removeAttribute('aria-label')
  }
}
export const askMessages = (): Promise<void> => import('../community/api/messages').then((m) => m.unreadThreads()).then(showMessages, () => {})
export const idle: (f: () => void) => unknown = 'requestIdleCallback' in window ? (f) => requestIdleCallback(f, { timeout: 500 }) : (f) => setTimeout(f, 200)
/** What the sample does of itself, day after day, is in the list and in no count (WEB-331): a held lap that passed one, a duel or a review it asks for. */
const unasked = (i: ActivityItem): boolean => isLater(i.by?.id) || (!!i.sample && /^(duel|review-asked):/.test(i.id))
let asked = false, late = false, heard = false, told = Date.now()
/** Laps' activity at once; what the rest of the community has (community/news.ts) is worked out later, when the page has had its time. */
export function askUnread(): void {
  if (!heard) { heard = true; onKept((names) => { if (names.includes(import.meta.env.VITE_ONLINE ? 'activity' : '~scenes')) { late = asked; askUnread(); idle(() => void speak().catch(() => {})) /* nobody asked for it: with the server gone there is nothing to say (SRV-102) */ } }) }
  if (asked || document.hidden) return
  asked = true
  late = false
  idle(() => void api.unread().then(async (n) => {
    if (!import.meta.env.VITE_ONLINE && awayUntil()) n = 0
    showUnread(n)
    await rested()
    void askMessages()
    const [{ seenAt, waiting = [] }, { news }] = await Promise.all([api.activity(null), import('../community/news')])
    showWaits(waitingOf(waiting).length)
    if (awayUntil()) return   // the server counts what staff said; nothing else calls them
    await new Promise((ok) => setTimeout(ok, 1500))
    if (location.hash !== '#/activity') showUnread(n + (await news()).filter((i) => i.at > seenAt && !unasked(i) && !isQuiet(i.kind, quiet())).length)
  }).catch(() => {}).finally(() => { asked = false; if (late) askUnread() /* something came while it was being asked about: it waited for the next minute */ }))
}
/** Those that are still to be answered, by the reader's own clock and what they want to hear of. */
export const waitingOf = (all: readonly ActivityItem[]): ActivityItem[] => all.filter((i) => !isQuiet(i.kind, quiet()) && !(i.on && over(i.on, i.onAt)))
const LINE: Partial<Record<ActivityItem['kind'], string>> = { reply: 'replied to you', comment: 'commented on your lap', mention: 'mentioned you', beaten: 'took your record', follow: 'follows you', club: 'has news for your club' }
/** Not where it is to be seen already. */
const news = (): boolean => !document.hidden && location.hash !== '#/activity' && !document.querySelector('.cm, dialog[open]')
/** Something just happened: said once, at most every ten seconds. */
async function speak(): Promise<void> {
  if (Date.now() - told < 10_000 || !news() || awayUntil()) return
  const off = quiet(), i = (await api.activity(null)).items.find((x) => LINE[x.kind] && !isQuiet(x.kind, off) && !isLater(x.by?.id))
  if (!i || i.at <= told || Date.now() - i.at > 30_000) return
  told = Date.now()
  const { toast } = await import('../kit/toast')
  toast(`${i.who.name} ${LINE[i.kind]}`, { news, action: { label: 'View', run: () => { location.hash = i.lap ? `#/lap/${encodeURIComponent(i.lap.id)}` : i.club && i.href ? i.href : '#/activity' } } })
}
