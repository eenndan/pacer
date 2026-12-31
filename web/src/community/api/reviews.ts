// 6 Reviews (community.md §4.6). Collections: `review-asks`, `reviews`, `review-marks`.
import { meanwhile } from '../../social/meanwhile'
import { isoOf } from '../../days/when'
import { ASKED_MOST } from '../../reviews/limits'
import { api } from '../../social/api'
import { SocialError, type LapPost, type LapRef } from '../../social/contracts'
import { ranked } from '../../social/maths'
import { readTalk, type Talk } from '../../talk/clock'
import { dropSounds, putSound, soundOf } from '../../talk/keep'
import { factsOf, why } from '../facts'
import { dressed, paged } from '../paged'
import { byFile } from '../../friends/names'
import { lapsOf, lost, reader, signedIn, visible, type Reader } from '../reader'
import { play } from '../scenes'
import { asksScene, reviewsScene } from '../scenes/reviews.scene'
import { collection, newId } from '../store'
import { no, words } from '../text'
import { NOTE_MAX, type Page, type Review, type ReviewAsk, type ReviewBox, type ReviewChange, type ReviewDraft, type ReviewNote, type ReviewRequest } from '../types'

interface KeptAsk { id: string; by: string; postId: string; vs?: string; ask: string; corners: number[]; people?: string[]; clubId?: string; anyone?: true; at: number; closed?: true }
interface KeptReview { id: string; by: string; of: string; at: number; notes: ReviewNote[]; first: number; summary: string; changed?: number; /** The two laps it is spoken over. */ a?: string; b?: string; talk?: Talk }
const asks = collection<KeptAsk>('review-asks'), kept = collection<KeptReview>('reviews'), marks = collection<{ id: string; by: string; of: string; at: number }>('review-marks')
/** For useLive. */
export const REVIEWS = ['review-asks', 'reviews', 'review-marks']

/** `by`: who answers, of a sample's own request; its words are made of the two laps' figures. */
interface Made { id: string; by: string; at: number; vs: string }
interface Row extends KeptAsk { sample?: boolean; made?: Made[] }
async function rows(r: Reader, where: 'list' | 'page'): Promise<Row[]> {
  const clubs = new Set((await api.clubs()).flatMap((c) => (c.member ? c.id : []))), all = await asks.list(), now = Date.now()
  const mine = all.filter((k) => k.by === r.id), acts = mine.map((k) => ({ id: k.id, at: k.at, postId: k.postId, people: k.people ?? [], open: !!k.anyone || !!k.clubId })), answers = await play(r, reviewsScene, acts, 'page')
  const own = all.filter((k) => k.by === r.id || k.anyone || k.people?.includes(r.id) || (k.clubId && clubs.has(k.clubId))).map((k): Row => ({ ...k, made: answers.filter((m) => m.it.of === k.id && m.it.vs).map((m) => ({ id: m.id, by: m.by, at: m.at, vs: m.it.vs! })) }))
  const sample = (await play(r, asksScene, undefined, where)).map((m): Row => ({ id: m.id, by: m.by, at: m.at, postId: m.it.postId, vs: m.it.vs, ask: m.it.ask, corners: [], ...(m.it.mine ? { people: [r.id] } : { anyone: true as const }), sample: true, ...(m.it.by && m.it.answeredAt! <= now ? { made: [{ id: `rv-${m.id}`, by: m.it.by, at: m.it.answeredAt!, vs: m.it.vs }] } : {}) }))
  return [...own, ...sample].filter((k) => visible(r, { by: k.by, laps: [k.postId] }, where)).sort((a, b) => b.at - a.at)
}
async function made(r: Reader, lap: LapPost, m: Made): Promise<KeptReview | null> {
  const vs = (await lapsOf([m.vs], r)).get(m.vs)
  if (!vs) return null
  const f = await factsOf(lap, vs), at = (c: { apex: number }) => Math.round(c.apex * lap.trace.lengthM), top = f.lost[0], keep = f.won[0]
  const notes: ReviewNote[] = [...f.lost.slice(0, 2).map((c, i): ReviewNote => ({ id: `${m.id}-${i}`, atM: at(c), kind: 'try', text: ((w) => (/^brakes/.test(w) ? 'Move the braking point a little later.' : /^on the/.test(w) ? 'Be off the brakes sooner.' : /slowest/.test(w) ? 'Keep more speed at the slowest point.' : /way in/.test(w) ? 'Come in with more speed.' : 'Leave the corner with more speed.'))(why(c)) })),
    ...(keep ? [{ id: `${m.id}-k`, atM: at(keep), kind: 'keep' as const, text: 'Quicker here. Leave it as it is.' }] : [])]
  const first = top?.n ?? f.corners[0]?.n ?? 1
  return { id: m.id, by: m.by, of: '', at: m.at, notes: notes.sort((a, b) => a.atM - b.atM), first, summary: top ? `Against ${vs.author.name}'s lap, start with C${first}.` : `Close to ${vs.author.name}'s lap.${f.level ? '' : ` The gap: ${f.compared.rest}.`}` }
}
async function dress(r: Reader, k: Row): Promise<ReviewRequest> {
  const laps = await lapsOf([k.postId, ...(k.vs ? [k.vs] : [])], r), lap = laps.get(k.postId), vs = k.vs ? laps.get(k.vs) : undefined, by = new Set((await marks.list()).map((m) => m.of))
  if (!lap) throw lost('That lap')
  const all = [...(await kept.list()).filter((x) => x.of === k.id && visible(r, { by: x.by }, 'page')), ...(await Promise.all((k.made ?? []).filter((m) => visible(r, { by: m.by }, 'page')).map((m) => made(r, lap, k.vs ? { ...m, vs: k.vs } : m)))).flatMap((x) => x ?? [])].sort((a, b) => a.at - b.at)
  const reviews = all.map((x): Review => ({ id: x.id, by: r.person(x.by)!, at: x.at, notes: x.notes.map((n) => (by.has(n.id) ? { ...n, done: true as const } : n)), first: x.first, summary: x.summary, ...(x.changed ? { changed: x.changed } : {}), ...(x.talk ? { spoken: { a: x.a!, b: x.b!, talk: x.talk } } : {}), ...(by.has(x.id) ? { helped: true as const } : {}), ...(r.sample(x.by) ? { sample: true } : {}) }))
  const next = reviews[0] && r.posts.filter((p) => p.author.id === k.by && ranked(p) && p.track.id === lap.track.id && p.vehicleClass === lap.vehicleClass && p.conditions === lap.conditions && p.createdAt > reviews[0]!.at && (!p.droveOn || p.droveOn >= isoOf(reviews[0]!.at))).sort((a, b) => a.lapTimeS - b.lapTimeS || a.createdAt - b.createdAt)[0] /* as the server has it */, after: LapRef | undefined = next && { id: next.id, author: next.author, lapTimeS: next.lapTimeS, createdAt: next.createdAt }
  const corners = k.corners.length || !vs ? k.corners : (await factsOf(lap, vs)).lost.slice(0, 2).map((c) => c.n).sort((a, b) => a - b)
  const club = k.clubId ? await api.club(k.clubId).catch(() => null) : null, users = (k.people ?? []).flatMap((id) => r.person(id) ?? [])
  return { id: k.id, lap, ...(vs ? { vs } : {}), ask: k.ask, corners, to: { ...(users.length ? { users } : {}), ...(club ? { club: { id: club.id, name: club.name } } : {}), ...(k.anyone ? { anyone: true as const } : {}) }, at: k.at, state: k.closed ? 'closed' : reviews.length ? 'answered' : 'open', reviews,
    ...(after ? { after } : {}), ...(k.by === r.id ? { mine: true } : {}), ...(k.sample ? { sample: true } : {}) }
}
const one = async (r: Reader, id: string): Promise<Row> => { const k = (await rows(r, 'page')).find((x) => x.id === id); if (!k) throw lost('That request'); return k }

/** open: that the reader may answer, the unanswered first; asked: of the reader by name; mine. Newest first. */
export async function reviews(box: ReviewBox, cursor?: string | null): Promise<Page<ReviewRequest>> {
  const r = await reader(), all = await rows(r, 'list')
  return dressed(paged(all.filter((k) => (box === 'mine' ? k.by === r.id : box === 'asked' ? k.people?.includes(r.id) : k.by !== r.id && !k.closed)), cursor, 8), (k) => dress(r, k))
}
export async function reviewRequest(id: string): Promise<ReviewRequest> { const r = await reader(); return dress(r, await one(r, id)) }
export async function askReview(d: ReviewAsk): Promise<ReviewRequest> {
  const r = await reader(), lap = r.lap(d.postId), people = (d.to.handles ?? []).map((h) => { const u = r.byHandle(h); if (!u || r.blocked(u.id)) throw lost('That driver'); return u.id })
  signedIn(r)
  if (lap?.author.id !== r.id || lap.source) throw new SocialError('forbidden', 'Ask about a lap of your own.')
  if (people.some((id) => byFile({ id }))) throw no('Whoever came in a lap file reads no requests here. Send them a file.')
  if (lap.visibility === 'private') throw no('Only you can see this lap. Let others see it first.')
  if (lap.visibility === 'followers' && (d.to.anyone || d.to.clubId || people.some((id) => !r.follows(id, r.id)))) throw no('Only followers can see this lap: ask one of them.')
  if ((d.corners?.length ?? 0) > ASKED_MOST || people.length > 3) throw no(`${ASKED_MOST} corners and three drivers at most.`)
  if (!people.length && !d.to.clubId && !d.to.anyone) throw no('Choose whom to ask.')
  const id = newId('rq', d.key), ask = words(d.ask, 200, 'Ask one question.')
  await asks.change(id, (was) => was ?? { id, by: r.id, postId: d.postId, ...(d.vs ? { vs: d.vs } : {}), ask, corners: [...new Set(d.corners ?? [])], ...(people.length ? { people } : {}), ...(d.to.clubId ? { clubId: d.to.clubId } : {}), ...(d.to.anyone ? { anyone: true as const } : {}), at: Date.now() })
  return reviewRequest(id)
}
export async function closeReview(id: string): Promise<void> { const r = await reader(); await asks.change(id, (was) => (was?.by === r.id ? { ...was, closed: true } : was)) }
export async function sendReview(requestId: string, d: ReviewDraft): Promise<Review> {
  const r = await reader(), me = signedIn(r), k = await one(r, requestId), id = newId('rv', d.key)
  if (k.by === r.id || k.closed) throw new SocialError('forbidden', "That can't be reviewed.")
  if (!(d.first > 0)) throw no('Say which corner to work on first.')
  const v: KeptReview = { id, by: r.id, of: k.id, at: Date.now(), first: d.first, summary: words(d.summary, 500), notes: d.notes.slice(0, 20).map((n, i) => ({ ...n, id: `${id}-${i}`, text: words(n.text, NOTE_MAX) })) }
  if (!v.notes.length && !d.spoken) throw no('Write a note, or answer by voice.')
  if (d.spoken) {
    const { a, b } = d.spoken, laps = [r.lap(a), r.lap(b)], talk = readTalk(d.spoken.talk, (p) => p === a || p === b)
    if (laps.some((p) => !p)) throw lost('One of the laps')
    if (!talk || !talk.sound !== !d.sound || a === b || (a !== k.postId && b !== k.postId) || laps[0]!.track.id !== laps[1]!.track.id) throw no('That talk can’t be sent. Record it again.')
    Object.assign(v, { a, b, talk })
    // The sound first: a review never says it has one that is not there.
    if (d.sound) await putSound(id, r.id, d.sound)
  }
  await kept.change(id, (was) => was ?? v).catch(async (e) => { if (d.sound) await dropSounds(id).catch(() => {}); throw e })
  return { id, by: me, at: v.at, notes: v.notes, first: v.first, summary: v.summary, ...(d.spoken ? { spoken: d.spoken } : {}) }
}
/** One's own, put right after it was sent. */
export async function changeReview(id: string, asked: ReviewChange): Promise<ReviewRequest> {
  const r = await reader(), was = await kept.get(id)
  if (was?.by !== r.id) throw new SocialError('forbidden', "That isn't yours to change.")
  const d: ReviewChange = { ...(asked.was ? was : {}), ...meanwhile(asked, was, { notes: 'the notes', first: 'where to begin', summary: 'the words' }) } as ReviewChange
  if (!d.notes.length && !was.talk) throw no('Write a note, or take the review back.')
  await kept.change(id, (now) => now && { ...now, first: d.first, summary: words(d.summary, 500), changed: Date.now(), notes: d.notes.slice(0, 20).map((n, i) => { const text = words(n.text, NOTE_MAX), old = now.notes.find((h) => h.kind === n.kind && h.text === text && h.atM === n.atM && h.toM === n.toM); return { ...n, text, id: old?.id ?? `${id}-${Date.now()}${i}` } }) })
  return reviewRequest(was.of)
}
/** Of a lap whose driver did not ask. Without a server everybody else is invented, or came in a file: nobody would read it. */
export async function reviewLap(_postId: string, _d: Omit<ReviewDraft, 'spoken' | 'sound'>): Promise<ReviewRequest> { throw no('Send them a file: nobody reads a review here.') }
/** One's own, with its voice. Answers with how to bring it back, for as long as the page is open. */
export async function removeReview(id: string): Promise<() => Promise<void>> {
  const r = await reader(), was = await kept.get(id), sound = await soundOf(id)
  if (was?.by !== r.id) throw new SocialError('forbidden', "That isn't yours to delete.")
  await kept.remove(id)
  await dropSounds(id)
  return async () => { if (sound) await putSound(id, r.id, sound); await kept.put(was) }
}
async function mark(of: string, on: boolean): Promise<void> {
  const r = await reader(), id = `${r.id}|${of}`
  signedIn(r)
  if (on) await marks.put({ id, by: r.id, of, at: Date.now() })
  else await marks.remove(id)
}
export const noteDone = (noteId: string, on = true): Promise<void> => mark(noteId, on)
export const markHelped = (reviewId: string, on = true): Promise<void> => mark(reviewId, on)
/** How many drivers said that this one helped them. */
export async function helped(handle: string): Promise<number> {
  const r = await reader(), id = r.byHandle(handle)?.id, all = await rows(r, 'page'), said = new Set((await marks.list()).map((m) => m.of))
  const by = [...(await kept.list()).filter((x) => x.by === id && said.has(x.id)).map((x) => x.of), ...all.flatMap((k) => (k.made ?? []).filter((m) => m.by === id && said.has(m.id)).map(() => k.id))]
  return new Set(by.map((of) => all.find((k) => k.id === of)?.by).filter(Boolean)).size
}
