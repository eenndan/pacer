// SRV-100: what the first page says to do, onto the card for the next session (WEB-282), which Home shows at the track: seven of seven new people looked for a way to take it along
// and found none. Asked for once the page is there, to know whether it is on the card already.
import type { Session } from '../contracts'
import { whoReads } from '../community/reader'
import { allCards, cardId, edit, joined, newCorner, WORDS, type Card, type Corner } from '../store/card'
import type { Lead } from './lead'
import { store } from './store'

const nameOf = (s: Session): string => { const p = store.get().place; return s.track.name ?? (p?.s === s ? p.name : 'My track') }
/** The corner by its place on the lap: a card may have it by another number. */
function at(s: Session, n: number): { spot: number; left: boolean; is: (x: Corner) => boolean } | null {
  const c = s.corners, k = c?.list.find((x) => x.n === n)
  if (!c || !k || !(c.refDistM > 0)) return null
  const spot = k.apexDist / c.refDistM, left = k.direction === 'left'
  return { spot, left, is: (x) => x.left === left && (x.pair ? Math.abs(x.pair.here - spot) < 0.02 : x.base ? spot >= x.base.enter && spot <= x.base.exit : Math.abs((x.spot ?? -1) - spot) < 0.02) }
}
async function cardOf(s: Session): Promise<{ of: Pick<Card, 'id' | 'by' | 'name' | 'trackId'>; had?: Card }> {
  const by = (await whoReads()).id, name = nameOf(s), demo = !!store.get().demo, had = (await allCards(by)).find((c) => c.id.startsWith('demo|') === demo && c.name.trim().toLowerCase() === name.trim().toLowerCase())
  return { of: had ? { id: had.id, by, name: had.name, ...(had.trackId ? { trackId: had.trackId } : {}) } : { id: cardId(by, name, demo), by, name }, ...(had ? { had } : {}) }
}
/** The card's address where the corner is on it with something to do; null: it is not. */
export async function keptAs(s: Session, lead: Lead): Promise<string | null> {
  const k = at(s, lead.n), { had } = await cardOf(s)
  return k && had?.corners.some((x) => k.is(x) && !x.auto && (x.tip || x.words)) ? had.name : null
}
/** What the driver had put there to do in corner `n` of the earlier recording `then`, before `from`, when this one was driven; '' for none. `now`: the card is of its track. */
export async function setOut(then: Session, now: Session, n: number, from: number): Promise<string> {
  const k = at(then, n), { had } = await cardOf(now), x = k && had?.corners.find((c) => k.is(c) && !c.auto && c.at < from && (c.words || c.tip))
  return x ? (x.words && !x.theirs ? x.words : x.tip ?? '') : ''
}
/** Puts it there; answers with the card's name. Throws `FULL` where three are chosen already. */
export async function keepNext(s: Session, lead: Lead, tip: string): Promise<string> {
  const k = at(s, lead.n), { of } = await cardOf(s)
  if (!k) throw new Error('no such corner')
  await edit(of, (was) => {
    const there = was.find(k.is), { auto: _, ...old } = there ?? ({} as Corner)
    return there ? was.map((x) => (x === there ? { ...old, tip: tip.slice(0, WORDS) } as Corner : x)) : joined(was, newCorner({ n: lead.n, left: k.left, spot: k.spot, tip: tip.slice(0, WORDS) }), k.is)
  })
  return of.name
}
