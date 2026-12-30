// What friends said to each other over their laps (WEB-287): kept here from file to file, and packed into the next one. A turn that is here is never
// said anew by a file, so nobody can rewrite what was said; one that a file claims for the reader, and that this browser did not send, is marked.
import type { AnalysisNote } from '../community/types'
import { type Reader, whoReads, withOwn } from '../community/reader'
import { collection } from '../community/store'
import type { LapPost, SharedLap, User } from '../social/contracts'
import type { Talk } from '../talk/clock'
import { dropSounds, mute, putSound, soundOf } from '../talk/keep'
import { dayNow, faceOf } from './faces'
import { EXCHANGE_MAX, PEOPLE_MAX, bounded, merged, samePerson, voiced, type Exchange, type Turn } from './exchange'
import { renamed, type Letter, type LetterAnalysis, type Person } from './letter'
import { beside, type KeptLetter } from './letters'
import { mayGo } from './names'

export interface KeptSaid { title: string; text: string; a: string; b: string; notes: AnalysisNote[]; talk?: Talk }
export interface KeptTurn { id: string; by: number; at: number; note: string; /** A post. */ lap?: string; analysis?: KeptSaid; /** Sent from here. */ mine?: true; /** Mine, and what became of its file (went.ts): saved, handed to another app, or sent, by the reader's own word (WEB-308). */ out?: Out; more?: string }
export type Out = 'saved' | 'shared' | 'sent'
export interface KeptTalk { id: string; by: string; at: number; talk: string; people: Person[]; turns: KeptTurn[] }
export const TALKS = 'friend-talks', TURNS_KEPT = 60
/** Each file may name eight people, and a backup takes no more than 200 of a talk: past so many, those who said nothing go. */
const PEOPLE_KEPT = 60
const kept = collection<KeptTalk>(TALKS)
export const turnSound = (id: string): string => `file-${id}`
const hex = (): string => crypto.randomUUID().replace(/-/g, '')
export const newTurn = (): string => `t-${hex()}`

/** An analysis of a file, over the laps that are here; undefined: one of them is not. */
export function saidHere(x: LetterAnalysis, laps: readonly (LapPost | null)[]): KeptSaid | undefined {
  const name = (i: string) => laps[Number(i)]?.id, a = laps[x.a], b = laps[x.b]
  if (!a || !b || a.id === b.id || a.track.id !== b.track.id) return undefined
  return { title: x.title, text: x.text, a: a.id, b: b.id, notes: x.notes.map(({ drawing, ...n }, i): AnalysisNote => { const d = drawing && renamed(drawing, name); return { ...n, id: `n${i + 1}`, ...(d ? { drawing: d } : {}) } }), ...(x.talk ? { talk: inked(x.talk, name) } : {}) }
}
/** And back: `at` names a lap by its place in the file. */
export function saidAway(x: Pick<KeptSaid, 'title' | 'text' | 'notes' | 'talk'> & { a: string; b: string }, at: (id: string) => string | undefined): LetterAnalysis | undefined {
  const a = at(x.a), b = at(x.b)
  if (a === undefined || b === undefined || a === b) return undefined
  return { title: x.title, text: x.text, a: Number(a), b: Number(b), notes: x.notes.map(({ id: _, drawing, ...n }) => { const d = drawing && renamed(drawing, at); return { ...n, ...(d ? { drawing: d } : {}) } }), ...(x.talk ? { talk: inked(x.talk, at) } : {}) }
}
const inked = ({ ink, ...t }: Talk, name: (id: string) => string | undefined): Talk => { const d = ink && renamed(ink, name); return { ...t, ...(d ? { ink: d } : {}) } }

/** A file from before there were talks in them: the lap's own name, and what is said with it, name its turn. The same file twice is one turn. */
async function nameless(ref: string, { note, analysis }: Letter): Promise<Exchange> {
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${ref}${note}${JSON.stringify(analysis ?? null)}`)))
  return { id: `x-${ref.slice(2)}`, turn: `t-${[...sum.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('')}`, people: [], turns: [] }
}
const seat = (people: Person[], p: Person): number => { const i = people.findIndex((x) => samePerson(x, p)); return i < 0 ? people.push(p) - 1 : i }

/** What a file says, put to what is here. `laps`: the posts of its laps, in its order. `sounds`: by the turn, cleaned already. */
export async function takeTalk(ref: string, lap: SharedLap, letter: Letter, laps: readonly (LapPost | null)[], sounds: Map<string, Blob>, sound?: Blob): Promise<{ talk: string; /** Something in it was not here. */ news: boolean }> {
  const r = await withOwn(), x = letter.exchange ?? await nameless(ref, letter), all = (await kept.list()).filter((k) => k.by === r.id), id = `${r.id}|${x.id}`
  if (sound) sounds.set(x.turn, sound)
  const { handle, name, avatarSeed } = letter.from ?? lap.author, sender = { handle, name, avatarSeed }
  const own = new Map(all.flatMap((k) => k.turns.flatMap((t) => (t.mine ? [[t.id, { t, by: k.people[t.by]! }] as const] : []))))
  const came: Turn[] = [...x.turns, { id: x.turn, by: -1, at: lap.sharedAt, note: letter.note, ...(letter.from ? {} : { lap: 0 }), ...(letter.analysis ? { analysis: letter.analysis } : {}) }]
  const here = new Set(all.flatMap((k) => k.turns.map((t) => t.id))), quiet = new Set<string>()
  for (const [turn, b] of sounds) if (!here.has(turn)) await putSound(turnSound(turn), r.id, b).catch(() => quiet.add(turn))   // no room: the talk goes on without it
  await kept.change(id, (was) => {
    const people = [...was?.people ?? []], seats = x.people.map((p) => seat(people, p)), mine = seat(people, sender)
    const turns = came.map((t): KeptTurn => {
      const o = own.get(t.id)
      if (o) return { ...o.t, by: seat(people, o.by) }
      const said = t.analysis && saidHere(t.analysis, laps), post = t.lap === undefined ? undefined : laps[t.lap]?.id
      if (said?.talk && quiet.has(t.id)) said.talk = mute(said.talk)
      return { id: t.id, by: t.by < 0 ? mine : seats[t.by]!, at: Math.min(t.at, Math.max(Date.now(), dayNow())) /* the day it is here has its midnight in London still to come, east of there */, note: t.note, ...(post ? { lap: post } : {}), ...(said ? { analysis: said } : {}), ...(t.more ? { more: t.more } : {}) }
    })
    const all = merged(was?.turns ?? [], turns).slice(-TURNS_KEPT), k = { id, by: r.id, at: Date.now(), talk: x.id, people, turns: all }
    return people.length > PEOPLE_KEPT ? only(k, (_, i) => i === mine || seats.includes(i) || all.some((t) => t.by === i)) : k
  })
  return { talk: x.id, news: came.some((t) => !here.has(t.id)) }
}

/** A talk with these of its people, and what they said. */
function only(k: KeptTalk, stays: (p: Person, i: number) => boolean): KeptTalk {
  const at = k.people.map((p, i) => stays(p, i)), people = k.people.filter((_, i) => at[i])
  return people.length === k.people.length ? k : { ...k, people, turns: k.turns.flatMap((t) => (at[t.by] ? { ...t, by: at.slice(0, t.by).filter(Boolean).length } : [])) }
}
/** As the reader sees it, answers it and hands it on: without whomever they blocked (WEB-298). The record keeps them, for when they no longer are. */
const heard = (r: Reader, k: KeptTalk): KeptTalk => only(k, (p, i) => !r.blocked(faceOf(r, p).id) || k.turns.some((t) => t.mine && t.by === i))
export const about = (t: KeptTurn): string[] => [...(t.analysis ? [t.analysis.b, t.analysis.a] : []), ...(t.lap ? [t.lap] : [])]
const inIt = (k: KeptTalk, lap: string): boolean => k.turns.some((t) => about(t).includes(lap))
export const talks = async (): Promise<KeptTalk[]> => { const r = await withOwn(); return (await kept.list()).flatMap((k) => (k.by === r.id ? heard(r, k) : [])).filter((k) => k.turns.length).sort((a, b) => b.at - a.at) }
export const talk = async (x: string): Promise<KeptTalk | null> => { const r = await withOwn(), k = await kept.get(`${r.id}|${x}`), is = k && heard(r, k); return is?.turns.length ? is : null }
/** The last talk about each of these friends' laps. */
export async function talksOver(laps: readonly LapPost[]): Promise<KeptTalk[]> {
  const all = await talks()
  return [...new Set(laps.filter((p) => p.source === 'file' && !p.mine).flatMap((p) => all.find((k) => inIt(k, p.id)) ?? []))]
}
/** Whether each of them is in it already, and no two people here have that name: then nothing in it is news to anybody. */
export const within = (r: Reader, k: KeptTalk, names: readonly string[]): boolean => !!names.length && names.every((n) => k.people.some((p) => p.name === n) && new Set([...k.people.filter((p) => p.name === n).map((p) => p.handle), ...r.people.filter((u) => u.name === n && !r.sample(u.id)).map((u) => u.id.split(':')[1])]).size === 1)
/** Whether it is the reader who sits there: by the name they have, or by one they had when they said something from here. */
export const isMe = (k: KeptTalk, i: number, me: Pick<User, 'handle' | 'name'>): boolean => { const said = k.turns.filter((t) => t.by === i); return samePerson(k.people[i]!, me) || (!!said.length && said.every((t) => t.mine)) }
export const othersIn = (k: KeptTalk, me: Pick<User, 'handle' | 'name'>): Person[] => k.people.filter((_, i) => !isMe(k, i, me))

/** The laps a talk is about, the newest turns' first, as far as there is room: a turn whose laps do not all go says it without them. */
export function lapsFor(r: Reader, turns: readonly KeptTurn[], have: readonly string[], room: number): LapPost[] {
  const out: LapPost[] = []
  for (const t of [...turns].reverse()) {
    const need = about(t).filter((id) => !have.includes(id) && !out.some((p) => p.id === id)), posts = [...new Set(need)].flatMap((id) => { const p = r.lap(id); return p && mayGo(p) ? p : [] })
    if (posts.length === new Set(need).size && out.length + posts.length <= room) out.push(...posts)
  }
  return out
}
export interface Packed { exchange: Exchange; voices: Blob[]; /** Turns that say less than here, or stay. */ less: number }
/** These talks for a file: one goes on under its own name; several, or none, begin a new one. */
export async function pack(from: readonly KeptTalk[], me: Person, others: readonly Person[], turn: string, fresh: string, at: (id: string) => string | undefined, room: number): Promise<Packed> {
  const people: Person[] = [], sounds = new Map<string, Blob>(), id = from.length === 1 ? from[0]!.talk : fresh
  const all = from.flatMap((k) => k.turns.map((t) => ({ t, who: k.people[t.by]! }))).filter(({ t }, i, a) => a.findIndex((y) => y.t.id === t.id) === i)
  if (from.length > 1) all.sort((a, b) => a.t.at - b.t.at)
  let less = 0
  const said = all.map(({ t, who }): Turn => {
    const analysis = t.analysis && saidAway(t.analysis, at), lap = t.lap === undefined ? undefined : at(t.lap)
    if ((t.analysis && !analysis) || (t.lap && lap === undefined)) less++
    return { id: t.id, by: seat(people, who), at: t.at, note: t.note, ...(lap === undefined ? {} : { lap: Number(lap) }), ...(analysis ? { analysis } : {}), ...(t.more ? { more: t.more } : {}) }
  })
  while (new Set(said.map((t) => t.by)).size > PEOPLE_MAX - 1) { said.shift(); less++ }
  const fit = bounded(said, Math.min(EXCHANGE_MAX, room))
  for (const t of fit.turns) if (t.analysis?.talk?.sound) { const b = await soundOf(turnSound(t.id)); if (b) sounds.set(t.id, b) }
  const { turns, voices } = voiced(fit.turns, sounds), now: Person[] = []
  // Those who still say something in it, and those it is for.
  const there = turns.map((t) => ({ ...t, by: seat(now, people[t.by]!) }))
  for (const p of [me, ...others]) if (now.length < PEOPLE_MAX) seat(now, p)
  return { exchange: { id, turn, people: now, turns: there }, voices, less: less + fit.less }
}
/** What was sent, in its talk here. */
export async function keepSent(x: Exchange, from: readonly KeptTalk[], me: Person, t: Omit<KeptTurn, 'by' | 'mine'>, sound?: Blob): Promise<void> {
  const r = await withOwn(), id = `${r.id}|${x.id}`, going = new Set(x.turns.map((y) => y.id))
  let said = t
  if (t.analysis?.talk?.sound && !(sound && await putSound(turnSound(t.id), r.id, sound).then(() => true, () => false))) said = { ...t, analysis: { ...t.analysis, talk: mute(t.analysis.talk) } }
  await kept.change(id, (was) => {
    const people = [...was?.people ?? []], had = [...was?.turns ?? []]
    for (const p of x.people) seat(people, p)
    if (!was) for (const k of from) for (const y of k.turns) if (going.has(y.id) && !had.some((z) => z.id === y.id)) had.push({ ...y, by: seat(people, k.people[y.by]!) })
    return { id, by: r.id, at: Date.now(), talk: x.id, people, turns: [...had.filter((y) => y.id !== t.id), { ...said, by: seat(people, me), mine: true as const }].slice(-TURNS_KEPT) }
  })
}
/** A lap that is deleted takes its place in the talks along; a talk without a friend's lap in it goes, and its sounds. */
export async function dropFromTalks(r: Reader, lap: string): Promise<void> {
  for (const { id, by } of await kept.list()) if (by === r.id) {
    let quiet: string[] = []
    // As it is when it is written: another tab may have put a turn to it meanwhile (WEB-298).
    await kept.change(id, (k) => {
      quiet = []
      if (!k || !inIt(k, lap)) return k
      const turns = k.turns.map(({ lap: l, analysis, ...t }): KeptTurn => ({ ...t, ...(l && l !== lap ? { lap: l } : {}), ...(analysis && analysis.a !== lap && analysis.b !== lap ? { analysis } : {}) })), on = turns.some((t) => about(t).some((id) => id !== lap && r.lap(id)?.source))
      quiet = k.turns.flatMap((t, i) => (t.analysis?.talk?.sound && !(on && turns[i]!.analysis) ? [t.id] : []))
      return on ? { ...k, turns } : undefined
    })
    // A turn may stand in a second talk, which goes on speaking.
    if (quiet.length) { const still = new Set((await kept.list()).flatMap((k) => k.turns.flatMap((t) => (t.analysis?.talk?.sound ? [t.id] : [])))); await dropSounds(...quiet.filter((t) => !still.has(t)).map(turnSound)) }
  }
}
/** Everything the reader said, when all that is theirs goes. What friends said stays. */
export async function dropMine(by: string): Promise<void> {
  for (const k of await kept.list()) if (k.by === by && k.turns.some((t) => t.mine)) {
    await dropSounds(...k.turns.flatMap((t) => (t.mine && t.analysis?.talk?.sound ? [turnSound(t.id)] : [])))
    await kept.change(k.id, (was) => { const turns = was?.turns.filter((t) => !t.mine) ?? []; return was && turns.length ? { ...was, turns } : undefined })
  }
}
const more = collection<{ id: string; by: string; sentMs?: number; out?: Out }>('friend-more')
/** My lap times beside theirs (letters.ts `More`) go when all that is mine does (WEB-298). */
export async function forgetSent(by: string): Promise<void> {
  for (const m of await more.list()) if (m.by === by && m.sentMs !== undefined) await more.change(m.id, (was) => { if (!was) return was; const { sentMs: _, out: __, ...rest } = was; return rest })
}

// ---- what came with a lap, kept beside it (letters.ts reads it; here, so that Home does not carry how it is written) ---------------------------
const letters = collection<KeptLetter>('friend-letters'), sent = collection<{ id: string; by: string; of: string }>('friend-sent')
/** `laps`: the posts here of the file's laps, in its order; one that could not be taken in is null. `sound`: of the talk in it. */
export async function keepLetter(ref: string, l: Letter, laps: readonly (LapPost | null)[], sound?: Blob): Promise<KeptLetter> {
  const r = await withOwn(), post = laps[0]!, said = l.analysis && saidHere(l.analysis, laps)
  const of = l.answers && (await sent.get(`${r.id}|${l.answers}`))?.of, answers = of && r.lap(of) ? of : undefined   // not one deleted since
  const k: KeptLetter = { id: `${r.id}|${post.id}`, by: r.id, post: post.id, ref, at: Date.now(), note: l.note, ...(l.drivenOn ? { drivenOn: l.drivenOn } : {}), ...(answers ? { answers } : {}), ...(l.from ? { from: l.from } : {}),
    ...(said ? { analysis: said } : {}) }, at = `file-${post.id}`
  // The sound first: a letter never says it has one that is not there. `checkLetter` holds the drawings to the two laps, so both are here.
  if (sound && k.analysis?.talk?.sound) await putSound(at, r.id, sound)
  else if (k.analysis) await dropSounds(at)
  // The same lap sent again (WEB-261): what is not said this time stays as it was said before.
  return (await letters.change(k.id, (was) => ({ ...was, ...k, note: k.note || was?.note || '' })))!
}
export const noteSent = async (ref: string, postId: string): Promise<void> => { const { id } = await whoReads(); await sent.put({ id: `${id}|${ref}`, by: id, of: postId }) }
export const dropLetter = (by: string, postId: string): Promise<void> => letters.remove(`${by}|${postId}`).then(() => more.remove(`${by}|${postId}`)).then(() => dropSounds(`file-${postId}`))
/** The helmet of the file these laps came in; what the first file said of a lap stands. */
export const noteSeed = async (posts: readonly LapPost[], seed: number): Promise<void> => { const is = seed < 0 ? 1e10 - seed : seed; for (const p of posts) if (p.source) await beside(p.id, (m) => ({ seed: is, ...m })) }   // none of ours is under 0; one that is stays its own
