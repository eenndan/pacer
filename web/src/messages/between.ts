// What stands between two people besides their words: who asked whom for a review, what the answer was, their duels (SRV-101). Every coach and every pupil who walked looked for it where they
// talk to each other, and found "Say hello". Nothing is sent or kept for it: it is read from where it is, by the rules of there, so who muted or blocked somebody has it here no more than there.
import { duels } from '../community/api/duels'
import { reviews } from '../community/api/reviews'
import type { Duel, Page, ReviewBox, ReviewRequest } from '../community/types'
import { headline } from '../duels/words'
import type { IconName } from '../kit/icons'
import type { User } from '../social/contracts'
import { to } from '../social/routes'

export interface Between {
  id: string; at: number; who: User; mine: boolean; icon: IconName; href: string
  /** In the conversation: what it is, and what was said in it. */
  title: string; words?: string
  /** In the list, in one line. */
  line: string
  /** Something is still to be done, by whom. */
  waits?: 'me' | 'them'
}

const until = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })
const first = (u: User): string => u.name.split(' ')[0]!
function ofReview(q: ReviewRequest, me: string): Between[] {
  const href = to.review(q.id), out: Between[] = [], open = q.state !== 'closed'
  if (q.mine) for (const u of q.to.users ?? []) {
    const waits = open && !q.reviews.some((v) => v.by.id === u.id)
    out.push({ id: `ask-${q.id}-${u.id}`, at: q.at, who: u, mine: true, icon: 'eye', href, title: 'You asked for a review', words: q.ask, line: `You asked for a review: ${q.ask}`, ...(waits ? { waits: 'them' } : {}) })
  }
  else out.push({ id: `ask-${q.id}`, at: q.at, who: q.lap.author, mine: false, icon: 'eye', href, title: `${first(q.lap.author)} asks for your review`, words: q.ask, line: `Asks for your review: ${q.ask}`, ...(open && !q.reviews.some((v) => v.by.id === me) ? { waits: 'me' } : {}) })
  for (const v of q.reviews) {
    const own = v.by.id === me, words = [v.summary, ...v.notes.map((n) => n.text)].filter(Boolean).join('\n') || 'Answered by voice'
    if (own ? !q.mine : q.mine) out.push({ id: `review-${v.id}`, at: v.at, who: own ? q.lap.author : v.by, mine: own, icon: 'check', href, title: own ? 'Your review' : `${first(v.by)}'s review`, words, line: `${own ? 'You: ' : ''}${words.replace(/\n/g, ' · ')}` })
  }
  return out
}
function ofDuel(d: Duel): Between[] {
  if (!d.me) return []
  const who = d[d.me === 'from' ? 'to' : 'from'].user, mine = d.me === 'from', over = d.state === 'finished', said = headline(d)
  const title = d.state === 'asked' ? (mine ? `You challenged ${first(who)}` : `${first(who)} challenges you`) : over ? 'Your duel is over' : d.state === 'running' ? 'Your duel' : mine ? `You challenged ${first(who)}` : `${first(who)} challenged you`
  const words = d.state === 'asked' ? `${d.track.name}${mine ? ', not answered yet' : ''}` : `${said}, ${d.track.name}${d.state === 'running' ? `\nUntil ${until.format(d.endsAt)}` : ''}`
  return [{ id: `duel-${d.id}`, at: over || d.state === 'lapsed' ? d.endsAt : d.startsAt ?? d.askedAt, who, mine, icon: 'flag-checkered', href: to.duel(d.id), title, words, line: `${d.state === 'asked' ? title : 'Duel'}: ${d.state === 'asked' ? words : said}`, ...(d.state === 'asked' ? { waits: mine ? 'them' : 'me' } : {}) }]
}
/** Those that did not come are not there: the conversations are, all the same. */
const got = <T,>(p: Promise<T>, none: T): Promise<T> => p.catch(() => none)
const NONE: Page<ReviewRequest> = { items: [], next: null }
/** `handle`: all with that one; without, the last of everybody's. The oldest first. */
export async function between(me: string, handle?: string): Promise<Between[]> {
  const box = (b: ReviewBox) => got(reviews(b, null, handle), NONE), [asked, mine, two] = await Promise.all([box('asked'), box('mine'), got(duels(handle), [])])
  const all = [...asked.items.filter((q) => !q.mine).flatMap((q) => ofReview(q, me)), ...mine.items.flatMap((q) => ofReview(q, me)), ...two.flatMap(ofDuel)]
  return all.filter((x) => !handle || x.who.handle === handle).sort((a, b) => a.at - b.at)
}
