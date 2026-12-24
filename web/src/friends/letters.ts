// The laps friends sent as files (WEB-229), and what came with them. A lap out of a file is a post of the reader's own copy (social/inOut.ts);
// here is only what a post has no room for. Collections: `friend-letters` (what came), `friend-sent` (which of my laps went, under which id,
// so that an answer finds the lap it answers). Nobody else sees any of it.
import { lapsOf, reader, type Reader } from '../community/reader'
import { collection } from '../community/store'
import type { AnalysisNote } from '../community/types'
import type { LapPost, User } from '../social/contracts'
import type { Person } from './letter'
import type { Talk } from '../talk/clock'
import type { Out } from './talks'
import { doubtOf, earlier, rawOf, whoOf, type Doubt, type Said, type Sent as FromFile } from './person'

export interface KeptLetter {
  id: string; by: string; post: string
  /** The lap's own id in files: what an answer names. */
  ref: string
  at: number; note: string; drivenOn?: string
  /** A post of mine. */
  answers?: string
  /** Who sent it, where that is not the lap's driver (WEB-287). */
  from?: Person
  analysis?: { title: string; text: string; a: string; b: string; notes: AnalysisNote[]; talk?: Talk }
}
export const LETTERS = 'friend-letters'
const kept = collection<KeptLetter>(LETTERS)

/** Not what somebody the reader blocked wrote of another's lap (WEB-298); their own laps are gone with them already. */
const heard = (r: Reader, { by, from: f }: KeptLetter): boolean => by === r.id && !(f && r.blocked(`f:${f.handle}:${f.name}`))
export const letterOf = async (postId: string): Promise<KeptLetter | null> => { const r = await reader(), k = await kept.get(`${r.id}|${postId}`); return k && heard(r, k) ? k : null }
export const letters = async (r: Reader): Promise<KeptLetter[]> => (await kept.list()).filter((k) => heard(r, k) && !!r.lap(k.post))

/** Who wrote a letter, as somebody to show: the friend there is by that name, else only what the file says of them, who has no page here. */
export const writerOf = (r: Reader, k: KeptLetter): User | undefined => { const f = k.from, id = f && `f:${f.handle}:${f.name}`; return f ? r.person(id!) ?? { id: id!, ...f, homeTrackId: null, bio: '' } : r.lap(k.post)?.author }

// ---- who sent it, and what became of it (WEB-288) ----------------------------------------------------------
/** Beside a friend's lap, by its post. `sentMs`: my lap that went to them for it. `seen`: opened with mine beside it, or put aside. */
interface More { id: string; by: string; /** The helmet its file came with. */ seed?: number; sentMs?: number; /** What became of that file (went.ts). */ out?: Out; seen?: number }
interface Same { id: string; by: string; as: string }
export const FRIENDS = [LETTERS, 'friend-more', 'friend-same'] as const
const more = collection<More>('friend-more'), sameAs = collection<Same>('friend-same')
export const beside = async (post: string, f: (m: More) => More): Promise<void> => { const { id } = await reader(), at = `${id}|${post}`; await more.change(at, (was) => f(was ?? { id: at, by: id })) }
export const noteAnswered = (post: string, lapTimeS: number, out: Out = 'saved'): Promise<void> => beside(post, (m) => ({ ...m, sentMs: Math.round(lapTimeS * 1000), out, seen: Date.now() }))
export const noteSeen = (post: string): Promise<void> => beside(post, (m) => ({ ...m, seen: m.seen ?? Date.now() }))
/** This driver is `as`, or with their own name nobody else. Null: the reader takes it back. */
export async function sayWho(raw: string, as: string | null): Promise<void> { const { id } = await reader(), at = `${id}|${raw}`; await (as === null ? sameAs.remove(at) : sameAs.put({ id: at, by: id, as })) }

/** One lap a friend sent, with all that is known of it. `lap.author.id` is the person, whom two files may share or one name may hide two of. */
export interface FriendLap { lap: LapPost; raw: string; at: number; letter?: KeptLetter; sentMs?: number; out?: Out; seen?: number; doubt?: Doubt }
/** What was put together under one name by the reader's word: to be taken apart again. */
export const joinedBy = async (person: string): Promise<string[]> => { const { id } = await reader(); return (await sameAs.list()).flatMap((s) => (s.by === id && s.as === person && s.id !== `${id}|${person}` ? [s.id.slice(id.length + 1)] : [])) }

/** Everything friends sent, in the order it was driven; of one track, or everywhere. */
export async function sentLaps(trackId?: string, r?: Reader): Promise<FriendLap[]> {
  const from = r ?? (await reader()), mine = <T extends { by: string }>(all: T[]): T[] => all.filter((x) => x.by === from.id), post = (x: { id: string }) => x.id.slice(from.id.length + 1)
  const all = from.posts.filter((p) => p.source && p.author.id !== from.id)
  if (!all.length) return []
  const [ls, ms, ss] = await Promise.all([kept.list().then((l) => l.filter((k) => heard(from, k))), more.list().then(mine), sameAs.list().then(mine)])
  const letter = new Map(ls.map((k) => [k.post, k])), extra = new Map(ms.map((m) => [post(m), m])), said: Said = new Map(ss.map((s) => [post(s), s.as]))
  // Every track's, or who is who would depend on where one looks.
  const sent = all.map((p) => { const k = letter.get(p.id), m = extra.get(p.id), x: FromFile = { id: p.id, author: p.author, ...(m?.seed === undefined ? {} : { seed: m.seed }) }; return { p, k, m, x, at: k?.at ?? p.createdAt, when: { ...(k?.drivenOn ? { drivenOn: k.drivenOn } : {}), createdAt: p.createdAt, at: k?.at ?? p.createdAt } } }).sort((a, b) => a.at - b.at || (a.p.id < b.p.id ? -1 : 1))
  const names = new Map<string, string[]>()   // two people of one name are told apart by a number
  const called = (who: string, name: string): string => { const l = names.get(name) ?? []; if (!l.includes(who)) names.set(name, [...l, who]); const i = names.get(name)!.indexOf(who); return i ? `${name} (${i + 1})` : name }
  const out = sent.map(({ p, k, m, x, at, when }, i) => {
    const raw = rawOf(x), who = whoOf(raw, said), doubt = doubtOf(x, sent.slice(0, i).map((o) => o.x), said)
    return { p, when, author: { ...p.author, id: who, name: called(who, p.author.name), avatarSeed: x.seed ?? p.author.avatarSeed }, is: { raw, at, ...(k ? { letter: k } : {}), ...(m?.sentMs === undefined ? {} : { sentMs: m.sentMs, ...(m.out ? { out: m.out } : {}) }), ...(m?.seen === undefined ? {} : { seen: m.seen }), ...(doubt ? { doubt } : {}) } }
  }).filter((o) => !trackId || o.p.track.id === trackId).sort((a, b) => earlier(a.when, b.when))
  const whole = await lapsOf(out.map((o) => o.p.id), from)
  return out.flatMap(({ p, author, is }) => { const lap = whole.get(p.id); return lap ? [{ lap: { ...lap, author }, ...is }] : [] })
}
/** Sent for itself: another lap of theirs that a file brought beside its own has no letter, and is no visit of theirs; nor is one that a third person sent (WEB-287). */
export const visits = (all: readonly FriendLap[]): FriendLap[] => all.filter((f) => f.letter && !f.letter.from)
/** The lap they sent before this one, the same person at the same track. */
export function lapBefore(all: readonly FriendLap[], post: string): FriendLap | null {
  const x = visits(all).find((f) => f.lap.id === post), theirs = x ? visits(all).filter((f) => f.lap.author.id === x.lap.author.id && f.lap.track.id === x.lap.track.id) : []
  return theirs[theirs.findIndex((f) => f.lap.id === post) - 1] ?? null
}
/** Laps out of files, quickest first; of one track, or everywhere. */
export const friendLaps = async (trackId?: string, r?: Reader): Promise<LapPost[]> => (await sentLaps(trackId, r)).map((f) => f.lap).sort((a, b) => a.lapTimeS - b.lapTimeS)
/** Each driver's quickest. */
export function bestOfEach(laps: readonly LapPost[]): LapPost[] {
  const best = new Map<string, LapPost>()
  for (const p of laps) { const b = best.get(p.author.id); if (!b || p.lapTimeS < b.lapTimeS) best.set(p.author.id, p) }
  return [...best.values()].sort((a, b) => a.lapTimeS - b.lapTimeS)
}
export const isFriend = (r: Reader, u: User): boolean => u.id !== r.id && !r.sample(u.id)
