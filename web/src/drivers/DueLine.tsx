// For a coach, first on Home: which of their drivers has a new lap since their last review (SRV-97.33). It opened on a stranger's lap and a "7" at the bell (two of two). And under a review that was just sent: who is next.
import { useEffect, useState } from 'preact/hooks'
import { DRIVERS } from '../community/api/drivers'
import { onKept } from '../community/store'
import { useLive } from '../community/use'
import { Icon } from '../kit/Icon'
import { readAsked } from '../reviews/mine'
import { to } from '../social/routes'
import { DUE, dues, lookDue } from './due'
import { and, daySaid } from './now'

const NONE: ReadonlyMap<string, string> = new Map(), WATCHED = [...DRIVERS, 'reviews']
const warn = (e: unknown): void => console.warn('[due]', e)
export default function DueLine({ after }: { /** Whose lap was just reviewed: the next one, and not the list. */ after?: string | undefined }) {
  const got = useLive(() => dues.get('due'), [], [DUE]).data, [asks, ask] = useState<ReadonlyMap<string, string> | null>(after ? null : NONE)
  useEffect(() => {
    void lookDue(!!after).catch(warn)
    // Their own question goes before a lap they said nothing of: it stood open while the lap was reviewed.
    if (after) void readAsked().then((all) => ask(new Map(all.filter((q) => q.state === 'open' && !q.offered).map((q) => [q.lap.author.id, q.id]))), (e) => { warn(e); ask(NONE) })
    // Somebody was put on the list or taken off, blocked, or given a review elsewhere.
    return onKept((all) => { if (all.some((n) => WATCHED.includes(n))) void lookDue(true).catch(warn) })
  }, [])
  const now = Date.now(), due = (got?.due ?? []).filter((x) => x.id !== after).filter((x, i, all) => all.findIndex((y) => y.id === x.id) === i), x = due[0]
  if (!got?.n || !x || !asks) return null
  if (after) { const q = asks.get(x.id); return <a class="k-btn" href={to.review(q ?? `lap:${x.lap}`)} onClick={(e) => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); location.replace(e.currentTarget.href) /* Back is the list again, and not the review that is done */ }}>Next: {x.name}, {q ? 'asks for your review' : `new lap ${daySaid(x.at, now)}`}<Icon name="caret-right" size={16} /></a> }
  // Those of the last day by name: the others are a number.
  const day = daySaid(x.at, now), same = due.filter((y) => daySaid(y.at, now) === day), more = due.length - same.length
  return <a class="fd-open" href={`#/drivers?at=${encodeURIComponent(x.key)}`}><Icon name="users" size={20} /><span class="fd-kept"><span><b>{same.length > 3 ? `${same.length} of your drivers` : and(same.map((y) => y.name))}</b>: new {same.length > 1 ? 'laps' : 'lap'} {day}</span><small>{more ? `${more} more from earlier days, since your last review` : 'Since your last review'}</small></span><Icon name="caret-right" size={16} /></a>
}
