// SRV-100: what the first page says to do, onto the card for the next session (WEB-282), which Home shows at the track: four of four new people looked for a way to take it along
// and found none. Asked for once the page is there, to know whether it is on the card already.
import { follow } from './finish'
import type { Session } from '../contracts'
import { whoReads } from '../community/reader'
import { allCards, cardId, edit, joined, newCorner, WORDS, type Card, type Corner } from '../store/card'
import { MAX_ITEMS } from '../analysis/focusMax'
import type { Lead } from './lead'
import { store } from './store'
import { tokenOf } from '../social/mine'

export const nameOf = (s: Session): string => { const p = store.get().place; return s.track.name ?? (p?.s === s ? p.name : 'My track') }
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
/** The card's name where this is on it to do; null: it is not, or something else was kept of that corner before. */
export async function keptAs(s: Session, lead: Lead, tip: string): Promise<string | null> {
  const k = at(s, lead.n), { had } = await cardOf(s)
  return k && had?.corners.some((x) => k.is(x) && !x.auto && x.tip === tip.slice(0, WORDS)) ? had.name : null
}
/** What the driver had put there to do in corner `n` of the earlier recording `then`, before `from`, when this one was driven; '' for none. `now`: the card is of its track. */
export async function setOut(then: Session, now: Session, n: number, from: number): Promise<string> {
  const k = at(then, n), { had } = await cardOf(now), x = k && had?.corners.find((c) => k.is(c) && !c.auto && c.at < from && (c.words || c.tip))
  return x ? (x.words && !x.theirs ? x.words : x.tip ?? '') : ''
}
/** What the driver set out to do last, between the two recordings, in whichever corner: that is what they look for the next time, and not the corner the app had named (four of four, SRV-97.25). By its number on `then`.
 *  `name`: the track's, as the recording before has it: this one's is found a moment after it opens, and the note was looked for under "My track". */
export async function planned(then: Session, now: Session, name: string | null, after: number, before: number): Promise<{ n: number; words: string; /** The app's own advice, kept as it stood. */ app: boolean; /** Of a coach's words that were kept: whose. */ by?: string } | null> {
  const names = new Set([nameOf(now), name ?? nameOf(now)].map((n) => n.trim().toLowerCase())), all = (await allCards((await whoReads()).id)).filter((k) => !k.id.startsWith('demo|') && names.has(k.name.trim().toLowerCase())), c = then.corners
  if (!c?.list.length || store.get().demo) return null
  for (const x of all.flatMap((k) => k.corners).filter((x) => !x.auto && x.at > after && x.at < before && (x.words || x.tip)).sort((a, b) => b.at - a.at)) {
    const k = c.list.find((k) => at(then, k.n)?.is(x))
    if (k) return { n: k.n, words: (x.theirs ? x.words?.replace(/^[^\s:]+: /, '') : x.words) || x.tip!, app: !x.words, ...(x.theirs && x.words ? { by: /^([^\s:]+): /.exec(x.words)?.[1] ?? 'They' } : {}) }
  }
  return null
}
/** The track was given a name, `was` until then: what was kept of this recording's corners goes along. Others' may lie on the same nameless card. */
export async function renamed(s: Session, was: string, name = s.track.name): Promise<void> {
  const by = (await whoReads()).id, own = (s.corners?.list ?? []).map((c) => at(s, c.n)!), old = (await allCards(by)).find((c) => !c.id.startsWith('demo|') && c.name === was)
  if (!name || name === was || !old) return
  // Of a pair it is known which recording it is of: of two tracks nobody named, one took the other's along.
  const mine = old.corners.filter((x) => own.some((k) => k.is(x)) && (!x.pair || x.pair.own.startsWith(`rec:${tokenOf(s)}.`)))
  if (!mine.length) return
  let went: Corner[] = []   // what the other card has no room for stays where it is
  await edit({ id: cardId(by, name), by, name }, (has) => (went = [...has, ...mine.filter((x) => !has.some((y) => y.id === x.id))].slice(0, Math.max(MAX_ITEMS, has.length))))
  await edit({ id: old.id, by, name: old.name }, (has) => has.filter((x) => !mine.some((y) => y.id === x.id) || !went.some((y) => y.id === x.id)))
}
/** The laps begin elsewhere now, and with that every corner has another number and lies elsewhere on the lap: `had` are those of before. What is kept goes with its corner;
 *  not at a track with a name, whose card is of all its recordings, nor what is measured between two places of the lap. */
export async function moved(s: Session, had: NonNullable<Session['corners']>): Promise<void> {
  if (s.track.name) return
  const { of, had: card } = await cardOf(s), to = card && s.corners && follow(had, s.corners)
  if (to) await edit(of, (all) => all.map((x) => { const k = x.spot === undefined || x.base || x.pair ? null : to(x.spot, x.left); return k ? { ...x, ...k } : x }))
}
/** What the driver has written of this recording's corners already, by their numbers here: a note opens with it, but for one that has been driven. */
export async function noted(s: Session): Promise<Map<number, { words: string; /** Written before this was driven: it was for this one. */ old: boolean }>> {
  const { had } = await cardOf(s)
  return new Map((s.corners?.list ?? []).flatMap((c) => { const k = at(s, c.n), x = k && had?.corners.find(k.is); return x?.words && !x.theirs ? [[c.n, { words: x.words, old: x.at < (s.stats?.report?.wall ?? 0) }] as const] : [] }))
}
/** Other words of the driver's stand there than the field knew of. */
export class Written extends Error { constructor(readonly words: string) { super('written') } }
/** What the driver writes of corner `n` to do there; answers with the card's name. Throws `FULL` as well, and `Written` where there is more than `had`, the words they saw there: written over it they were gone without a word (SRV-97.39). */
export async function noteNext(s: Session, n: number, words: string, had: string): Promise<string> {
  const k = at(s, n), { of } = await cardOf(s)
  if (!k) throw new Error('no such corner')
  await edit(of, (was) => {
    const there = was.find(k.is)
    if (!there) return joined(was, newCorner({ n, left: k.left, spot: k.spot, words: words.slice(0, WORDS) }), k.is)
    if (there.words && !there.theirs && there.words !== had && there.words !== words.slice(0, WORDS)) throw new Written(there.words)
    const { auto: _, theirs: __, ...old } = there
    return was.map((x) => (x === there ? { ...old, at: Date.now(), words: words.slice(0, WORDS) } : x))   // meant from now on: a drive before it had not set out to do it
  })
  return of.name
}
/** Puts it there; answers with the card's name. Throws `FULL` where three are chosen already. */
export async function keepNext(s: Session, lead: Lead, tip: string): Promise<string> {
  const k = at(s, lead.n), { of } = await cardOf(s)
  if (!k) throw new Error('no such corner')
  // Kept anew, it is of what is driven from now on.
  await edit(of, (was) => {
    const there = was.find(k.is), { auto: _, ...old } = there ?? ({} as Corner)
    return there ? was.map((x) => (x === there ? { ...old, at: Date.now(), tip: tip.slice(0, WORDS) } as Corner : x)) : joined(was, newCorner({ n: lead.n, left: k.left, spot: k.spot, tip: tip.slice(0, WORDS) }), k.is)
  })
  return of.name
}
/** Asked for at the same moment: one piece to fetch. */
export { toldHere } from './toldHere'
