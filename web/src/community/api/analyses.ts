// 2 Analysis posts (community.md §4.2). Collections: `analyses`, `analysis-likes`, `analysis-talk`.
import { meanwhile } from '../../social/meanwhile'
import { answersOf } from '../../analyses/compose'
import { readDrawing } from '../../compare/drawing'
import { api } from '../../social/api'
import { SocialError, type LapPost, type User, type Visibility } from '../../social/contracts'
import { factsOf } from '../facts'
import { dressed, paged } from '../paged'
import { lapsOf, lost, mayReach, reader, signedIn, visible, widest, type Reader } from '../reader'
import { dice, play } from '../scenes'
import { analysesScene, analysisTalkScene } from '../scenes/analyses.scene'
import { collection, newId } from '../store'
import { no, words } from '../text'
import { letters, writerOf } from '../../friends/letters'
import type { Talk } from '../../talk/clock'
import { dropSounds, putSound } from '../../talk/keep'
import { NOTES_MAX, tableOf, tableSeen, type Analysis, type AnalysisDraft, type AnalysisEdit, type AnalysisNote, type AnalysisQuery, type NoteMark, type Page } from '../types'

interface Kept { id: string; by: string; a: string; b: string; title: string; text: string; notes: AnalysisNote[]; at: number; visibility: Visibility; answers?: string; editedAt?: number; talk?: Talk; more?: string[]; standsM?: number; seat?: number; look?: string }
interface KeptLike { id: string; by: string; of: string; at: number }
interface KeptTalk { id: string; by: string; of: string; text: string; at: number; atM?: number }
const kept = collection<Kept>('analyses'), likes = collection<KeptLike>('analysis-likes'), talk = collection<KeptTalk>('analysis-talk')
/** For useLive. */
export const ANALYSES = ['analyses', 'analysis-likes', 'analysis-talk', 'friend-letters']

/** One before it is dressed: a sample's has no words yet. */
type Row = Pick<Kept, 'id' | 'by' | 'a' | 'b' | 'at' | 'visibility' | 'answers'> & { own?: Kept; writer?: User; /** It came in a file (WEB-229): the reader's own copy. */ file?: true }
const WIDE: Visibility[] = ['private', 'followers', 'public']
const narrower = (a: Visibility, b: Visibility): Visibility => WIDE[Math.min(WIDE.indexOf(a), WIDE.indexOf(b))]!
async function rows(r: Reader, where: 'list' | 'page'): Promise<Row[]> {
  const own = (await kept.list()).map((k): Row => ({ ...k, own: k })), sample = (await play(r, analysesScene, undefined, where)).map((m): Row => ({ id: m.id, by: m.by, at: m.at, visibility: 'public', ...m.it }))
  const files = (await letters(r)).flatMap((k): Row[] => { const writer = writerOf(r, k)!, by = writer.id; return k.analysis ? [{ id: `file-${k.post}`, by, writer, a: k.analysis.a, b: k.analysis.b, at: k.at, visibility: 'private', file: true, own: { ...k.analysis, id: `file-${k.post}`, by, at: k.at, visibility: 'private' } }] : [] })
  return [...own, ...files, ...sample].filter((x) => {
    const a = r.lap(x.a), b = r.lap(x.b)
    if (x.file) return !!a && !!b && !r.blocked(x.by) && (!r.person(x.by) || visible(r, { by: x.by }, where))
    // Who wants no comparisons with their laps gets none from a sample driver either.
    if (!x.own && r.privacy.compare === 'nobody' && [a, b].some((p) => p?.author.id === r.id)) return false
    return a && b && visible(r, { by: x.by, laps: [x.a, x.b], with: [a.author.id, b.author.id], visibility: narrower(x.visibility, widest([a, b])) }, where)
  }).sort((p, q) => q.at - p.at || (p.id < q.id ? 1 : -1))
}
async function dress(r: Reader, all: readonly Row[], x: Row): Promise<Analysis> {
  const laps = await lapsOf([x.a, x.b], r), a = laps.get(x.a), b = laps.get(x.b), author = r.person(x.by) ?? x.writer
  if (!a || !b || !author) throw lost('One of the laps')
  let title = x.own?.title ?? '', text = x.own?.text ?? '', notes = x.own?.notes ?? []
  if (!x.own) {
    const { sampleWords } = await import('../../analyses/seeds')
    ;({ title, text, notes } = await sampleWords(x.id, x.by, a, b))
  }
  const liked = (await likes.list()).filter((l) => l.of === x.id && !r.blocked(l.by)), said = await comments(r, x)
  return { id: x.id, author, title, text, a, b, notes, createdAt: x.at, visibility: narrower(x.visibility, widest([a, b])), ...(x.answers ? { answers: x.answers } : {}), answerCount: all.filter((y) => y.answers === x.id).length,
    likeCount: liked.length + (x.own ? 0 : dice(`likes ${x.id}`).int(4, 38)), likedByMe: liked.some((l) => l.by === r.id), commentCount: said.length,
    ...(x.by === r.id ? { mine: true } : {}), ...(!r.person(x.by) ? { guest: true as const } : r.sample(x.by) ? { sample: true } : {}), ...(x.own?.editedAt ? { editedAt: x.own.editedAt } : {}), ...(x.own?.talk ? { talk: x.own.talk } : {}), ...tableSeen(x.own, await lapsOf(x.own?.more ?? [], r), b.track.id) }
}
const one = async (r: Reader, id: string): Promise<[Row, Row[]]> => { const all = await rows(r, 'page'), x = all.find((y) => y.id === id); if (!x) throw lost('That comparison'); return [x, all] }

export async function analysis(id: string): Promise<Analysis> {
  const r = await reader(), [x, all] = await one(r, id)
  return dress(r, all, x)
}
/** Newest first. */
export async function analyses(q: AnalysisQuery & { keep?: (a: LapPost, b: LapPost, author: User) => boolean } = {}, cursor?: string | null): Promise<Page<Analysis>> {
  const r = await reader(), all = await rows(r, 'list'), by = q.handle && r.byHandle(q.handle)?.id
  const some = all.filter((x) => { const a = r.lap(x.a)!, b = r.lap(x.b)!; return (!q.handle || x.by === by) && (!q.lapId || x.a === q.lapId || x.b === q.lapId) && (!q.trackId || a.track.id === q.trackId) && (!q.keep || q.keep(a, b, r.person(x.by) ?? x.writer!)) })
  return dressed(paged(some, cursor, 8), (x) => dress(r, all, x))
}
/** The laps this person wrote a comparison about (WEB-288). */
export const wroteOf = async (by: string): Promise<Set<string>> => new Set((await kept.list()).flatMap((k) => (k.by === by ? [k.a, k.b] : [])))
const finite = (...v: (number | undefined)[]) => v.every((x) => x === undefined || Math.abs(x) < 1e5)
const marked = (m: NoteMark | undefined): { mark?: NoteMark } => (m && (m.shape === 'arrow' || m.shape === 'ring') && finite(m.x, m.y, m.x2, m.y2) ? { mark: m } : {})
const noted = (all: AnalysisDraft['notes']): AnalysisNote[] => {
  if (all.length > NOTES_MAX) throw no(`${NOTES_MAX} notes at most.`)
  return all.map((n, i) => { if (n.toM !== undefined && !(n.toM > n.atM)) throw no('A stretch ends after it begins, and not over the line.'); return { atM: n.atM, ...(n.toM === undefined ? {} : { toM: n.toM }), id: `n${i + 1}`, text: words(n.text, 280), ...marked(n.mark), ...(n.drawing && readDrawing(n.drawing) ? { drawing: n.drawing } : {}) } }).sort((a, b) => a.atM - b.atM)
}
export async function postAnalysis(d: AnalysisDraft): Promise<Analysis> {
  const r = await reader(), a = r.lap(d.a), b = r.lap(d.b)
  signedIn(r)
  if (!a || !b) throw lost('One of the laps')
  if (a.id === b.id || a.track.id !== b.track.id) throw no('Two laps of one track can be compared.')
  // The sample drivers let everyone; the rule of this browser's own profile is for whoever else reads here (?social-as=).
  for (const p of [a, b]) if (!mayReach(r, p.author.id, r.sample(p.author.id) ? 'everyone' : r.privacy.compare)) throw new SocialError('forbidden', `${p.author.name} doesn't take comparisons with their laps.`)
  const id = newId('an', d.key), at = Date.now(), talk = d.talk && (await import('../../talk/clock')).readTalk(d.talk, (p) => p === a.id || p === b.id)
  if (d.talk && (!talk || !talk.sound !== !d.sound)) throw no('That talk can’t be posted. Record it again.')
  // The sound first: a post never says it has one that is not there.
  if (d.sound) await putSound(id, r.id, d.sound)
  await kept.change(id, (was) => was ?? { id, by: r.id, a: a.id, b: b.id, title: words(d.title, 80, 'Give it a title.'), text: words(d.text, 500), notes: noted(d.notes), at, visibility: narrower(d.visibility, widest([a, b])), ...(d.answers ? { answers: d.answers } : {}), ...(talk ? { talk } : {}), ...tableOf(d) }).catch(async (e) => { if (d.sound) await dropSounds(id).catch(() => {}); throw e })
  return analysis(id)
}
async function mine(id: string): Promise<Reader> {
  const r = await reader()
  signedIn(r)
  if ((await kept.get(id))?.by !== r.id) throw new SocialError('forbidden', "That isn't yours to change.")
  return r
}
export async function editAnalysis(id: string, asked: AnalysisEdit): Promise<Analysis> {
  await mine(id)
  await kept.change(id, (was) => {
    if (!was) return was
    const { talk: said, ...typed } = asked, c: AnalysisEdit = { ...(said === undefined ? {} : { talk: said }), ...meanwhile(typed, was, { title: 'the title', text: 'the text', notes: 'the notes', visibility: 'who sees it' }) }
    const { talk, ...rest } = was, next = c.talk === undefined ? talk : c.talk && talk ? { ...talk, words: words(c.talk.words, 1000) } : undefined
    return { ...rest, ...(next ? { talk: next } : {}), ...(c.title === undefined ? {} : { title: words(c.title, 80, 'Give it a title.') }), ...(c.text === undefined ? {} : { text: words(c.text, 500) }), ...(c.notes ? { notes: noted(c.notes) } : {}), ...(c.visibility ? { visibility: c.visibility } : {}), editedAt: Date.now() }
  })
  if (asked.talk === null) await dropSounds(id)
  return analysis(id)
}
export async function removeAnalysis(id: string): Promise<void> {
  await mine(id)
  await kept.remove(id)
  await dropSounds(id)
  await likes.remove(...(await likes.list()).flatMap((l) => (l.of === id ? l.id : [])))
  await talk.remove(...(await talk.list()).flatMap((l) => (l.of === id ? l.id : [])))
}
export async function likeAnalysis(id: string, on = true): Promise<Pick<Analysis, 'likedByMe' | 'likeCount'>> {
  const r = await reader()
  signedIn(r)
  await one(r, id)
  if (on) await likes.put({ id: `${r.id}|${id}`, by: r.id, of: id, at: Date.now() })
  else await likes.remove(`${r.id}|${id}`)
  const { likedByMe, likeCount } = await analysis(id)
  return { likedByMe, likeCount }
}
/** Those that answer this one with a lap of their own, oldest first. */
export async function answersTo(id: string): Promise<Analysis[]> {
  const r = await reader(), all = await rows(r, 'list')
  return Promise.all(all.filter((x) => x.answers === id).reverse().map((x) => dress(r, all, x)))
}

export interface AnalysisComment { id: string; analysisId: string; author: User; text: string; at: number; atM?: number; mine?: boolean; sample?: boolean }
interface Said { id: string; by: string; at: number; text?: string; atM?: number; n?: number }
async function comments(r: Reader, x: Row): Promise<Said[]> {
  const own = (await talk.list()).filter((t) => t.of === x.id && visible(r, { by: t.by }, 'page')), sample = await play(r, analysisTalkScene, [x], 'page')
  return [...own, ...sample.map((m) => ({ id: m.id, by: m.by, at: m.at, n: m.it.n }))].sort((a, b) => a.at - b.at)
}
export async function analysisComments(id: string): Promise<AnalysisComment[]> {
  const r = await reader(), [x] = await one(r, id), all = await comments(r, x), laps = await lapsOf([x.a, x.b], r)
  const f = all.some((c) => c.text === undefined) ? await factsOf(laps.get(x.a)!, laps.get(x.b)!) : null
  // Two of one voice do not say the same.
  const { say, voiceOf } = f ? await import('../voices') : ({} as typeof import('../voices'))
  const said = new Set<string>(), one_ = (by: string, n = 0): string => { let t = say(voiceOf(by), f!, n); if (said.has(t)) t = say(voiceOf(by), f!, n + 1); return t }
  return all.flatMap((c) => { const text = c.text ?? one_(c.by, c.n), again = c.text === undefined && said.has(text); said.add(text); return again ? [] : [{ ...c, text }] }).map(({ n: _, ...c }) => ({ id: c.id, analysisId: id, author: r.person(c.by)!, at: c.at, text: c.text, ...(c.atM === undefined ? {} : { atM: c.atM }), ...(c.by === r.id ? { mine: true } : {}), ...(r.sample(c.by) ? { sample: true } : {}) }))
}
export async function commentAnalysis(id: string, text: string, atM?: number, key?: string): Promise<AnalysisComment> {
  const r = await reader(), me = signedIn(r), t = words(text, 500, 'Write something first.'), cid = newId('at', key), at = Date.now()
  await one(r, id)
  await talk.put({ id: cid, by: r.id, of: id, text: t, at, ...(atM === undefined ? {} : { atM }) })
  return { id: cid, analysisId: id, author: me, text: t, at, ...(atM === undefined ? {} : { atM }), mine: true }
}
/** One's own words alone. */
export async function unsayAnalysis(word: string): Promise<void> {
  const r = await reader(), was = await talk.get(word)
  if (!was || was.by !== signedIn(r).id) throw new SocialError('not-found', "That isn't here any more.")
  await talk.remove(word)
}
/** The laps of the reader that could answer: of the same track, quickest first. */
export const answerWith = async (id: string): Promise<LapPost[]> => { const x = await analysis(id); return answersOf(x, await api.myLaps(x.a.track.id)) }
