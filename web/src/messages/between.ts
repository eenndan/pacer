// What stands between two people besides their words, in words: who asked whom for a review, what the answer was, their duels (SRV-101). Every coach and every pupil who walked looked for it where they talk
// to each other, and found "Say hello". Where it comes from: community/api/beside.ts, online the server.
import { LANG } from '../kit/lang'
import { beside } from '../community/api/beside'
import type { BesideRow } from '../community/types'
import { headline } from '../duels/words'
import type { IconName } from '../kit/icons'
import { to } from '../social/routes'

export interface Between {
  row: BesideRow; id: string; at: number; who: BesideRow['who']; icon: IconName; href: string
  /** In the conversation: what it is, and what was said in it. */
  title: string; words?: string
  /** In the list, in one line, what counts first: the end of it is cut off there. */
  line: string
}
const until = new Intl.DateTimeFormat(LANG, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }), LINE = 140
const flat = (s: string): string => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > LINE ? `${t.slice(0, LINE)}…` : t }
export function worded(x: BesideRow): Between {
  const name = x.who.name.split(' ')[0]!, base = { row: x, id: x.id, at: x.at, who: x.who }
  if (x.kind === 'ask') return { ...base, icon: 'eye', href: to.review(x.of), title: x.mine ? 'You asked for a review' : `${name} asks for your review`, words: x.text, line: flat(`${x.mine ? (x.waits ? 'No answer yet to your question' : 'You asked for a review') : 'Asks for your review'}: ${x.text}`) }
  if (x.kind === 'review') { const words = [x.text, ...(x.notes ?? []).map((n) => n.text)].filter(Boolean).join('\n') || 'Answered by voice'; return { ...base, icon: 'check', href: to.review(x.of), title: x.mine ? 'Your review' : `${name}'s review`, words, line: flat(`${x.mine ? 'You: ' : ''}${words.replace(/\n/g, ' · ')}`) } }
  const d = x.duel!, open = d.state === 'asked', run = d.state === 'running', said = headline(d), href = to.duel(x.of)
  return { ...base, icon: 'flag-checkered', href, title: run ? 'Your duel' : d.state === 'finished' ? 'Your duel is over' : x.mine ? `You challenged ${name}` : `${name} ${open ? 'challenges' : 'challenged'} you`,
    words: open ? `${x.text}${x.mine ? ', not answered yet' : ''}` : `${said}, ${x.text}${run ? `\nUntil ${until.format(d.endsAt)}` : ''}`,
    line: open ? (x.mine ? `Not answered yet: your challenge at ${x.text}` : `Challenges you to a duel at ${x.text}`) : `Duel: ${said}` }
}
/** With one driver, or everybody. The oldest first. */
export const between = async (handle?: string): Promise<Between[]> => (await beside(handle)).map(worded)
