// What goes with a lap to a friend (WEB-229), beside it in the `.pacerlap`: a note, the day, which lap it answers, up to three more laps, and an
// analysis with its notes and drawings. Pure, no DOM. A stranger may have written the file: every field is held to its range and copied by
// name, as lapFile.ts checkLap does; what is not named here is not kept. The format: docs/social/LAPFILE.md, "The letter".
import { readDrawing, type Drawing, type Shape } from '../compare/drawing'
import { NOTES_MAX, type NoteMark } from '../community/types'
import { HANDLE_RE, SocialError, type ClipFigures, type SharedLap } from '../social/contracts'
import { plainText } from '../social/outside'
import { trackLike } from '../social/sameTrack'
import { readTalk, type Talk } from '../talk/clock'
import { checkExchange, type Exchange } from './exchange'

export const NOTE_MAX = 500, OTHERS_MAX = 3, TITLE_MAX = 80, WORDS_MAX = 280
export interface LetterNote { atM: number; toM?: number; text: string; mark?: NoteMark; /** Its layers name laps by their place in the file: '0' the lap, '1' the first of `others`. */ drawing?: Drawing }
/** `a`, `b`: laps by their place in the file; the notes' places are on `b`. */
export interface LetterAnalysis { title: string; text: string; a: number; b: number; notes: LetterNote[]; /** WEB-252; its drawings name laps as a note's do, and its sound is a part of the file. */ talk?: Talk }
/** Somebody a file names, who need have no lap in it. */
export interface Person { handle: string; name: string; avatarSeed: number }
export interface Letter {
  note: string
  /** Who sends it, where that is not the driver of the lap (WEB-287): a coach, with the laps of two others. */
  from?: Person
  /** `2026-12-24`: only when its driver ticked it. */
  drivenOn?: string
  /** The id (lapFile.ts idOf) of the lap this one answers. */
  answers?: string
  others: SharedLap[]
  /** The figures of the first other lap's own video, whose bytes are a part of the file (WEB-238): there exactly when the part is. */
  clip?: ClipFigures
  analysis?: LetterAnalysis
  /** What was said before this, by whom (WEB-287): exchange.ts. */
  exchange?: Exchange
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi
/** Held as a lap's own driver is; whoever calls themselves "You" is "A friend", as there. */
export function personOf(v: unknown): Person | null {
  if (!isObject(v) || typeof v.handle !== 'string' || !HANDLE_RE.test(v.handle) || typeof v.name !== 'string' || v.name.length > 640 || !num(v.avatarSeed, -(2 ** 32), 2 ** 32)) return null
  const name = plainText(v.name).replace(/\p{Zs}+/gu, ' ')
  return !name || name.length > 40 || TAG.test(name) ? null : { handle: v.handle, name: /^you$/i.test(name) ? 'A friend' : name, avatarSeed: v.avatarSeed }
}
const TAG = /<[a-z!/?][^>]*>/i, FAR_M = 1e5

/** `v` as a letter about `lap`, or the first thing that is wrong, in a line. `check`: lapFile.ts checkLap. */
export function checkLetter(v: unknown, lap: SharedLap, check: (v: unknown) => SharedLap): Letter {
  const bad = (what: string): never => { throw new SocialError('invalid', `This lap can't be opened: ${what}.`) }
  const text = (x: unknown, what: string, max: number): string => {
    if (typeof x !== 'string') return bad(`${what} missing`)
    if (x.length > 16 * max) return bad(`${what} too long`)
    const s = plainText(x)
    if (TAG.test(s)) return bad(`${what.replace(/ is$/, '')} has HTML in it`)
    return s.length > max ? bad(`${what} too long`) : s
  }
  if (!isObject(v)) return bad('its letter is not one')
  const day = v.drivenOn, had = Date.parse(`${day}T00:00:00Z`)
  if (day !== undefined && !(typeof day === 'string' && /^20\d\d-\d\d-\d\d$/.test(day) && Number.isFinite(had) && new Date(had).toISOString().startsWith(day))) bad('its day is not one')
  if (v.answers !== undefined && !(typeof v.answers === 'string' && /^f-[0-9a-f]{32}$/.test(v.answers))) bad('what it answers is not a lap')
  const more = v.others ?? []
  if (!Array.isArray(more) || more.length > OTHERS_MAX) return bad('it has too many laps')
  const others = more.map((o): SharedLap => {
    const { clip, session: _, ...l } = check(o)
    if (clip) bad("another lap's video is missing")
    return trackLike(l.track, [lap.track]) ? l : bad('its laps are not of one track')
  })
  // Held to its lap as the lap's own is: a time for each sample, no longer than it says.
  const clip = v.clip === undefined ? undefined : check({ ...(more[0] ?? bad('its other video is of no lap')), clip: v.clip }).clip
  const laps = [lap, ...others], analysisOf = (v: unknown): LetterAnalysis => {
    const a = isObject(v) ? v : bad('its notes are missing')
    const at = (x: unknown): number => (Number.isInteger(x) && num(x, 0, laps.length - 1) ? x : bad('its notes are about no lap'))
    const [i, k] = [at(a.a), at(a.b)], len = laps[k]!.trace.lengthM + 1, all = a.notes
    if (i === k) bad('its notes are about one lap alone')
    if (!Array.isArray(all) || all.length > NOTES_MAX) return bad('it has too many notes')
    const analysis: LetterAnalysis = { title: text(a.title, 'its title is', TITLE_MAX) || bad('its title is empty'), text: text(a.text, 'its text is', NOTE_MAX), a: i, b: k, notes: all.map((n): LetterNote => {
      if (!isObject(n) || !num(n.atM, 0, len) || !(n.toM === undefined || (num(n.toM, 0, len) && n.toM > n.atM))) return bad('a note is about no place on the lap')
      return { atM: n.atM, ...(n.toM === undefined ? {} : { toM: n.toM as number }), text: text(n.text, 'a note is', WORDS_MAX), ...(n.mark === undefined ? {} : { mark: markOf(n.mark) ?? bad('a mark is not one') }), ...(n.drawing === undefined ? {} : { drawing: drawingOf(n.drawing, (id) => /^[0-3]$/.test(id) && Number(id) < laps.length) ?? bad('a drawing is not one') }) }
    }), ...(a.talk === undefined ? {} : { talk: readTalk(a.talk, (id) => id === String(i) || id === String(k)) ?? bad('its talk is not one') }) }
    if (analysis.talk && TAG.test(analysis.talk.words)) bad('its talk has HTML in it')
    return analysis
  }, analysis = v.analysis === undefined ? undefined : analysisOf(v.analysis)
  const exchange = v.exchange === undefined ? undefined : checkExchange(v.exchange, laps.length, { person: personOf, analysis: analysisOf })
  return { note: text(v.note, 'its note is', NOTE_MAX), ...(day === undefined ? {} : { drivenOn: day as string }), ...(v.answers === undefined ? {} : { answers: v.answers as string }), others, ...(v.from === undefined ? {} : { from: personOf(v.from) ?? bad('who sent it is nobody') }), ...(clip ? { clip } : {}), ...(analysis ? { analysis } : {}), ...(exchange ? { exchange } : {}) }
}

export function markOf(m: unknown): NoteMark | null {
  if (!isObject(m) || (m.shape !== 'arrow' && m.shape !== 'ring') || !num(m.x, -FAR_M, FAR_M) || !num(m.y, -FAR_M, FAR_M)) return null
  if (m.x2 === undefined && m.y2 === undefined) return { shape: m.shape, x: m.x, y: m.y }
  return num(m.x2, -FAR_M, FAR_M) && num(m.y2, -FAR_M, FAR_M) ? { shape: m.shape, x: m.x, y: m.y, x2: m.x2, y2: m.y2 } : null
}
/** readDrawing says whether it is one; this keeps of it only what a drawing has. */
export function drawingOf(v: unknown, of: (postId: string) => boolean): Drawing | null {
  let d: Drawing | null = null
  try { d = readDrawing(v) } catch { /* nested deeper than can be written out */ }
  if (!d || !d.layers.every((l) => of(l.postId))) return null
  const pt = (p: readonly number[]) => [p[0]!, p[1]!] as const
  const shape = (s: Shape): Shape[] => {
    if (s.k === 'circle') return [{ k: s.k, at: pt(s.at), rx: s.rx, ry: s.ry, c: s.c }]
    if (s.k !== 'text') return [{ k: s.k, p: s.p.map(pt), c: s.c, w: s.w }]
    const said = plainText(s.s)
    return said ? [{ k: s.k, at: pt(s.at), s: said, c: s.c }] : []
  }
  return { v: 1, at: d.at, holdS: d.holdS, layers: d.layers.map((l) => ({ postId: l.postId, clipS: l.clipS, shapes: l.shapes.flatMap(shape) })) }
}
/** The same drawing with its laps called something else: places in the file for ids here, and back. A layer of a lap that is not there goes. */
export function renamed(d: Drawing, name: (id: string) => string | undefined): Drawing | undefined {
  const layers = d.layers.flatMap((l) => { const postId = name(l.postId); return postId === undefined ? [] : [{ ...l, postId }] })
  return layers.length ? { ...d, layers } : undefined
}
