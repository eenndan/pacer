// The talk so far, inside a lap file (WEB-287): there is no server, so the file a person sends carries what was said before it, who said it, over
// which laps, and is answered by another file. Pure, no DOM. A stranger may have written it: held to its ranges and copied by name, as letter.ts
// does. The format: docs/social/LAPFILE.md, "The exchange".
import { SocialError } from '../social/contracts'
import { plainText } from '../social/outside'
import type { LetterAnalysis, Person } from './letter'

export const TURNS_MAX = 12, PEOPLE_MAX = 8, VOICES_MAX = 3
/** Of the text of a file, 1 MiB at most, the laps take most: so much is for what was said. */
export const EXCHANGE_MAX = 240_000
/** What a newer Pacer wrote in a turn and this one does not know: kept as it is, never shown or run, and handed on with that turn. */
export const MORE_MAX = 2000
export interface Turn {
  id: string
  /** One of `people`. */
  by: number
  /** The day it was sent, epoch ms at midnight UTC. */
  at: number
  note: string
  /** Their lap, by its place in the file. */
  lap?: number
  analysis?: LetterAnalysis
  /** Which of the file's parts `talk-1`… its sound is; none: the talk goes without. */
  voice?: number
  more?: string
}
export interface Exchange {
  id: string
  /** The name of what this file itself says: its letter's note and analysis. */
  turn: string
  people: Person[]
  /** Those before it, the oldest first. */
  turns: Turn[]
}

export const EXCHANGE_ID = /^x-[0-9a-f]{32}$/, TURN_ID = /^t-[0-9a-f]{32}$/
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const KNOWN = new Set(['id', 'by', 'at', 'note', 'lap', 'analysis', 'voice', 'more'])
/** `personOf`, `analysisOf`: letter.ts's own checks. `laps`: how many the file has. */
export function checkExchange(v: unknown, laps: number, has: { person: (v: unknown) => Person | null; analysis: (v: unknown) => LetterAnalysis }): Exchange {
  const bad = (what: string): never => { throw new SocialError('invalid', `This lap can't be opened: ${what}.`) }
  if (!isObject(v) || typeof v.id !== 'string' || !EXCHANGE_ID.test(v.id) || typeof v.turn !== 'string' || !TURN_ID.test(v.turn)) return bad('its talk so far is not one')
  if (!Array.isArray(v.people) || v.people.length > PEOPLE_MAX) return bad('there are too many people in it')
  if (!Array.isArray(v.turns) || v.turns.length > TURNS_MAX) return bad('too much was said in it')
  const people = v.people.map((p) => has.person(p) ?? bad('somebody in it is nobody')), ids = new Set([v.turn]), voices = new Set<number>()
  const turns = v.turns.map((t): Turn => {
    if (!isObject(t) || typeof t.id !== 'string' || !TURN_ID.test(t.id) || ids.has(t.id)) return bad('something said in it is not')
    ids.add(t.id)
    const whole = (x: unknown, lo: number, hi: number, what: string): number => (Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi ? x as number : bad(what))
    if (typeof t.note !== 'string' || t.note.length > 8000) return bad('a note in it is too long')
    const note = plainText(t.note), analysis = t.analysis === undefined ? undefined : has.analysis(t.analysis)
    if (note.length > 500) bad('a note in it is too long')
    if (/<[a-z!/?][^>]*>/i.test(note)) bad('a note in it has HTML in it')
    const voice = t.voice === undefined ? undefined : whole(t.voice, 1, VOICES_MAX, 'a voice in it is not one')
    if (voice && (voices.has(voice) || !analysis?.talk?.sound)) bad('a voice in it is of nobody')
    if (voice) voices.add(voice)
    if (!voice && analysis?.talk?.sound) bad('a voice in it is missing')
    const rest = Object.fromEntries(Object.entries(t).filter(([k]) => !KNOWN.has(k)))
    let more = typeof t.more === 'string' && t.more.length <= MORE_MAX ? t.more : ''
    if (Object.keys(rest).length) more = JSON.stringify(rest)
    return { id: t.id, by: whole(t.by, 0, people.length - 1, 'something in it was said by nobody'), at: whole(t.at, 1577836800000, 1e13, 'a day in it is out of range'), note,
      ...(t.lap === undefined ? {} : { lap: whole(t.lap, 0, laps - 1, 'a turn in it is about no lap') }), ...(analysis ? { analysis } : {}), ...(voice ? { voice } : {}), ...(more && more.length <= MORE_MAX ? { more } : {}) }
  })
  return { id: v.id, turn: v.turn, people, turns }
}
/** No more than fits: the oldest voices go first, then the oldest talks and drawings, then the oldest turns. Answers how many turns say less, or are gone. */
export function bounded(turns: readonly Turn[], most = EXCHANGE_MAX): { turns: Turn[]; less: number } {
  const size = (t: readonly Turn[]) => new TextEncoder().encode(JSON.stringify(t)).length
  const out = turns.slice(-TURNS_MAX), cut = new Set<string>()
  let less = turns.length - out.length
  for (let i = 0; i < out.length && size(out) > most; i++) {
    const { analysis: x, voice: _, ...t } = out[i]!
    if (!x) continue
    const { talk: __, ...words } = x
    out[i] = { ...t, analysis: { ...words, notes: x.notes.map(({ drawing: ___, ...n }) => n) } }
    cut.add(t.id)
  }
  while (size(out) > most) { const [t] = out.splice(0, 1); if (!cut.has(t!.id)) less++ }
  return { turns: out, less: less + cut.size }
}
/** The sounds that go along: of the newest three talks. The others keep what was done and say nothing. */
export function voiced<T>(turns: readonly Turn[], sounds: ReadonlyMap<string, T>): { turns: Turn[]; voices: T[] } {
  const voices: T[] = [], out = [...turns]
  for (let i = out.length - 1; i >= 0; i--) {
    const { voice: _, ...t } = out[i]!, talk = t.analysis?.talk, b = sounds.get(t.id)
    if (!talk?.sound) { out[i] = t; continue }
    if (b && voices.length < VOICES_MAX) { voices.push(b); out[i] = { ...t, voice: voices.length }; continue }
    const { sound: __, ...quiet } = talk
    out[i] = { ...t, analysis: { ...t.analysis!, talk: quiet } }
  }
  return { turns: out, voices }
}
/** What came put to what is here. A turn that is here is never said anew by a file; a new one stands after the one it followed there. */
export function merged<T extends { id: string }>(had: readonly T[], came: readonly T[]): T[] {
  const out = [...had]
  came.forEach((t, i) => {
    if (out.some((x) => x.id === t.id)) return
    const before = i ? out.findIndex((x) => x.id === came[i - 1]!.id) : -1, after = came.slice(i + 1).map((n) => out.findIndex((x) => x.id === n.id)).find((k) => k >= 0)
    out.splice(before >= 0 ? before + 1 : after ?? out.length, 0, t)
  })
  return out
}
export const samePerson = (a: Pick<Person, 'handle' | 'name'>, b: Pick<Person, 'handle' | 'name'>): boolean => a.handle === b.handle && a.name === b.name
