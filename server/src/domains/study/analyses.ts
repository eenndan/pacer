// Posted comparisons: two laps side by side with notes and a talk over them (web/src/community/api/analyses.ts).
import { meanwhile } from '../../../../web/src/social/meanwhile'
import { NOTES_MAX, tableSeen, type Analysis, type AnalysisNote, type AnalysisQuery, type LapPost, type Stood } from '../../../../web/src/community/types'
import { drawingOf } from '../../../../web/src/compare/drawing'
import { markOf } from '../../../../web/src/friends/letter'
import { SocialError, VISIBILITIES, type Page, type User, type Visibility } from '../../../../web/src/social/contracts'
import type { Talk } from '../../../../web/src/talk/clock'
import { Ctx, cursorIn, cursorOf, lost, mayNot, need, no } from '../../ctx'
import { lapsBy, peopleOf, personAt, tracksOf } from '../../dress'
import { limit } from '../../limit'
import { giving } from '../../media'
import { tell } from '../../live'
import { say, unsay } from '../../news'
import { ANALYSES, reach, seesAnalysis, seesLap, shownOf, stays, unblocked, unmuted } from '../../see'
import { tableIn } from '../talk/given'
import { and, list, sql, Sql } from '../../sql'
import type { Table } from '../table'
import { recountAnalyses } from './counted'
import { spokenOf, tied } from './spoken'
import { idIn, keyed, only, placeIn, text } from './typed'

/** As api/analyses.ts of the page has it, whose import would bring the whole app along. */
interface AnalysisComment { id: string; analysisId: string; author: User; text: string; at: number; atM?: number; mine?: boolean }
/** The page's `keep`, a function, cannot come here: `aboutMe` is what it asks for, others' comparisons with a lap of the reader's. */
export type Asked = AnalysisQuery & { aboutMe?: boolean }
interface Row { id: string; author_id: string; title: string; text: string; a_id: string; b_id: string; notes: string; stood: string | null; talk: string | null; visibility: Visibility; av: Visibility; bv: Visibility; answers: string | null; created_at: number; edited_at: number | null; likes: number; comments: number; liked: number }
const BY = new Sql('x.author_id', [])
const rows = (c: Ctx, where: Sql, tail = new Sql('', [])): Promise<Row[]> => c.all<Row>(sql`SELECT x.id, x.author_id, x.title, x.text, x.a_id, x.b_id, x.notes, x.stood, x.talk, x.visibility, CASE WHEN a.kept_by IS NULL THEN a.visibility ELSE 'private' END AS av, CASE WHEN b.kept_by IS NULL THEN b.visibility ELSE 'private' END AS bv,
  x.answers, x.created_at, x.edited_at, x.likes, x.comments, EXISTS (SELECT 1 FROM marks WHERE what = 'analysis-like' AND of_id = x.id AND by_id = ${c.who}) AS liked FROM ${ANALYSES} WHERE ${and(where, seesAnalysis(c))} ${tail}`)
const narrowest = (...all: Visibility[]): Visibility => (['private', 'followers', 'public'] as const).find((v) => all.includes(v))!

async function dress(c: Ctx, all: readonly Row[], whole = false): Promise<Analysis[]> {
  if (!all.length) return []
  const stood = new Map(all.flatMap((x) => (x.stood ? [[x.id, JSON.parse(x.stood) as Stood] as const] : []))), [laps, further, people, answered] = await Promise.all([lapsBy(c, all.flatMap((x) => [x.a_id, x.b_id]), whole), tracksOf(c, [...stood.values()].flatMap((t) => t.more ?? [])), peopleOf(c, all.map((x) => x.author_id)),
    c.all<{ id: string; n: number }>(sql`SELECT x.answers AS id, COUNT(*) AS n FROM ${ANALYSES} WHERE x.answers IN ${list(all.map((x) => x.id))} AND ${seesAnalysis(c)} GROUP BY x.answers`)])
  const n = new Map(answered.map((r) => [r.id, r.n]))
  return all.flatMap((x): Analysis[] => {
    const a = laps.get(x.a_id), b = laps.get(x.b_id), author = people.get(x.author_id)
    return a && b && author ? [{ id: x.id, author, title: x.title, text: x.text, a, b, notes: JSON.parse(x.notes) as AnalysisNote[], createdAt: x.created_at, visibility: narrowest(x.visibility, x.av, x.bv), ...(x.answers ? { answers: x.answers } : {}), answerCount: n.get(x.id) ?? 0,
      likeCount: x.likes, likedByMe: !!x.liked, commentCount: x.comments, ...(x.author_id === c.who ? { mine: true } : {}), ...(x.edited_at ? { editedAt: x.edited_at } : {}), ...(x.talk ? { talk: JSON.parse(x.talk) as Talk } : {}), ...tableSeen(stood.get(x.id), further, b.track.id) }] : []
  })
}
/** Those of these the reader may see, by id: for whatever they are attached to. */
export const analysesBy = async (c: Ctx, ids: Iterable<string>): Promise<Map<string, Analysis>> => new Map((await dress(c, await rows(c, sql`x.id IN ${list(new Set(ids))}`))).map((x) => [x.id, x]))
async function one(c: Ctx, id: unknown): Promise<Analysis> { const [x] = await dress(c, await rows(c, sql`x.id = ${idIn(id)}`), true); if (!x) throw lost('That comparison'); return x }

function notesOf(v: unknown, laps: readonly string[]): AnalysisNote[] {
  if (!Array.isArray(v)) throw no('That could not be read.')
  if (v.length > NOTES_MAX) throw no(`${NOTES_MAX} notes at most.`)
  return v.map((x, i): AnalysisNote => {
    const n = only(x, 'id', 'atM', 'toM', 'text', 'mark', 'drawing'), mark = n.mark === undefined ? null : markOf(n.mark), drawing = n.drawing === undefined ? null : drawingOf(n.drawing, (id) => laps.includes(id))
    return { ...placeIn(n), id: `n${i + 1}`, text: text(n.text, 280), ...(mark ? { mark } : {}), ...(drawing ? { drawing } : {}) }
  }).sort((a, b) => a.atM - b.atM)
}
const seenBy = (v: unknown): Visibility => { if (!VISIBILITIES.includes(v as Visibility)) throw no("That can't be chosen here."); return v as Visibility }
/** Whose laps these are, without the reader; and which of them may see the comparison, who alone are told of it. */
async function toldOf(c: Ctx, id: string): Promise<{ all: string[]; may: string[] }> {
  const r = await c.all<{ who: string; may: number }>(sql`SELECT u.id AS who, ('private' NOT IN (x.visibility, a.visibility, b.visibility) AND a.kept_by IS NULL AND b.kept_by IS NULL AND x.hidden_at IS NULL AND a.hidden_at IS NULL AND b.hidden_at IS NULL AND ('followers' NOT IN (x.visibility, a.visibility, b.visibility) OR EXISTS (SELECT 1 FROM ties WHERE kind = 'follow' AND by_id = u.id AND to_id = x.author_id))) AS may
    FROM ${ANALYSES} JOIN users u ON u.id IN (a.author_id, b.author_id) WHERE x.id = ${id} AND u.id <> ${c.who}`)
  return { all: r.map((x) => x.who), may: r.filter((x) => x.may).map((x) => x.who) }
}
const NAMES = ['analyses', 'activity']
async function spread(c: Ctx, id: string, /** Who could see it before. */ had: readonly string[] = []): Promise<void> {
  const { all, may } = await toldOf(c, id)
  await c.batch(all.map((to) => (may.includes(to) ? say(c, { to, kind: 'analysis', key: `analysis:${id}`, data: { analysis: id } }) : unsay(`analysis:${id}`, to))))
  tell(c, [c.who, ...may, ...had], { names: NAMES })
}
/** One's own to change. */
async function mine(c: Ctx, id: string): Promise<{ a_id: string; b_id: string }> {
  need(c)
  const x = await c.one<{ author_id: string; a_id: string; b_id: string }>(sql`SELECT author_id, a_id, b_id FROM analyses WHERE id = ${id}`)
  if (x?.author_id === c.who) return x
  throw (await rows(c, sql`x.id = ${id}`)).length ? mayNot("That isn't yours to change.") : lost('That comparison')
}

export const analyses = {
  analysis: one,
  analyses: async (c, q?: Asked, cursor?: string | null): Promise<Page<Analysis>> => {
    const { lapId, handle, trackId, aboutMe } = only(q ?? {}, 'lapId', 'handle', 'trackId', 'aboutMe'), at = cursorIn(cursor, 2), by = handle ? await personAt(c, idIn(handle)) : null
    if ((handle && !by) || (aboutMe && !c.me)) return { items: [], next: null }
    const all = await rows(c, and(by && sql`x.author_id = ${by.id}`, !!lapId && sql`x.a_id = ${idIn(lapId)} OR x.b_id = ${idIn(lapId)}`, !!trackId && sql`a.track_id = ${idIn(trackId)}`, unmuted(c, BY),
      !!aboutMe && sql`x.author_id <> ${c.who} AND x.id IN (SELECT y.id FROM laps m JOIN analyses y ON y.a_id = m.id WHERE m.author_id = ${c.who} UNION SELECT y.id FROM laps m JOIN analyses y ON y.b_id = m.id WHERE m.author_id = ${c.who})`,
      at && sql`x.created_at <= ${at[0]} AND (x.created_at < ${at[0]} OR (x.created_at = ${at[0]} AND x.id < ${at[1]}))`), sql`ORDER BY x.created_at DESC, x.id DESC LIMIT 9`)
    const on = all.slice(0, 8), last = on.at(-1)
    return { items: await dress(c, on), next: all.length > 8 && last ? cursorOf(last.created_at, last.id) : null }
  },
  postAnalysis: async (c, v: unknown): Promise<Analysis> => {
    need(c)
    const d = only(v, 'key', 'a', 'b', 'title', 'text', 'notes', 'visibility', 'answers', 'talk', 'sound', 'more', 'standsM', 'seat', 'look'), table = tableIn(d, d.a, d.b), id = keyed('an', c, d.key), ids = [idIn(d.a), idIn(d.b)], laps = await lapsBy(c, ids), a = laps.get(ids[0]!), b = laps.get(ids[1]!)
    if (!a || !b) throw lost('One of the laps')
    if (a.id === b.id || a.track.id !== b.track.id) throw no('Two laps of one track can be compared.')
    for (const p of [a, b]) if (!p.source) await reach(c, p.author.id, 'compare').catch((e) => { throw e instanceof SocialError && e.code === 'forbidden' ? new SocialError('forbidden', `${p.author.name} doesn't take comparisons with their laps.`) : e })
    const title = text(d.title, 80, 'Give it a title.'), notes = notesOf(d.notes, ids), visibility = seenBy(d.visibility), spoken = await spokenOf(c, d.talk, d.sound, ids), answers = d.answers === undefined ? null : idIn(d.answers)
    if (answers !== null && !(await rows(c, sql`x.id = ${answers} AND a.track_id = ${a.track.id}`)).length) throw lost('The comparison you answer')
    await limit(c, 'analysis', 30, 36e5)
    await giving(c, `talk:analysis:${id}`, spoken?.key ? [spoken.key] : [], [sql`INSERT INTO analyses (id, author_id, title, text, a_id, b_id, notes, stood, talk, sound_key, visibility, answers, created_at) SELECT ${id}, ${c.who}, ${title}, ${text(d.text, 500)}, a.id, b.id, ${JSON.stringify(notes)}, ${Object.keys(table).length ? JSON.stringify(table) : null}, ${spoken && JSON.stringify(spoken.talk)}, ${spoken?.key}, ${visibility}, ${answers}, ${c.now}
      FROM laps a JOIN laps b ON b.track_id = a.track_id WHERE a.id = ${a.id} AND b.id = ${b.id} AND ${seesLap(c, 'a')} AND ${seesLap(c, 'b')} ON CONFLICT (id) DO NOTHING`, ...(spoken?.key ? [tied(c, 'analysis', id, spoken)] : [])])
    const x = await one(c, id)
    if (!x.mine) throw no('That could not be read.')
    await spread(c, id)
    return x
  },
  editAnalysis: async (c, of: unknown, v: unknown): Promise<Analysis> => {
    const id = idIn(of), { a_id, b_id } = await mine(c, id), { may } = await toldOf(c, id)
    const asked = only(v, 'title', 'text', 'notes', 'visibility', 'talk', 'was'), is = (await c.one<{ title: string; text: string; notes: string; visibility: string; words: string | null }>(sql`SELECT title, text, notes, visibility, talk ->> '$.words' AS words FROM analyses WHERE id = ${id}`))!
    // Who sees it as the page has it: no more than see its laps. Of the voice its words are what is typed.
    const seen = asked.was ? (await one(c, id).catch(() => null))?.visibility ?? is.visibility : is.visibility, { talk, ...typed } = asked, said = talk === undefined || talk === null ? undefined : (talk as { words?: unknown }).words
    const { words: spoke, ...more } = meanwhile<Record<string, unknown>>({ ...typed, words: said }, { title: is.title, text: is.text, notes: JSON.parse(is.notes) as unknown, visibility: seen, words: is.words }, { title: 'the title', text: 'the text', notes: 'the notes', visibility: 'who sees it', words: 'what the voice says' }), d = { ...more, ...(talk === null ? { talk } : spoke === undefined ? {} : { talk: { words: spoke } }) } as typeof asked
    // Its author may have lost one of the laps: what they cannot see any more they cannot write on, but close it, or take their voice away, though nothing can be shown for it.
    if ((['title', 'text', 'notes'].some((k) => d[k] !== undefined) || d.talk || (d.visibility !== undefined && d.visibility !== 'private')) && !(await rows(c, sql`x.id = ${id}`)).length) throw lost('That comparison')
    const set = [sql`edited_at = ${c.now}`, ...(d.title === undefined ? [] : [sql`title = ${text(d.title, 80, 'Give it a title.')}`]), ...(d.text === undefined ? [] : [sql`text = ${text(d.text, 500)}`]), ...(d.notes === undefined ? [] : [sql`notes = ${JSON.stringify(notesOf(d.notes, [a_id, b_id]))}`]), ...(d.visibility === undefined ? [] : [sql`visibility = ${seenBy(d.visibility)}`]),
      // Of a talk its words can be typed anew, and no more; or it goes, with its sound.
      ...(d.talk === undefined ? [] : d.talk === null ? [sql`talk = NULL, sound_key = NULL`] : [sql`talk = json_set(talk, '$.words', ${text((d.talk as { words?: unknown }).words, 1000)})`])]
    const stood = sql`id = ${id} AND author_id = ${c.who} AND (title, text, notes, visibility, talk ->> '$.words') IS (${is.title}, ${is.text}, ${is.notes}, ${is.visibility}, ${is.words})`, done = await c.batch([...(d.talk === null ? [sql`UPDATE blobs SET used_by = NULL, at = 0 WHERE key = (SELECT sound_key FROM analyses WHERE ${stood})`] : []),
      sql`UPDATE analyses SET ${set.reduce((p, s) => sql`${p}, ${s}`)} WHERE ${stood}`])
    // Another device was quicker by a moment: decided anew, from what stands now.
    if (!done.at(-1)) return analyses.editAnalysis(c, of, v)
    await spread(c, id, may)
    return one(c, id)
  },
  /** Its sound, its likes and what was told of it go with it (migrations/0008). */
  removeAnalysis: async (c, of: unknown): Promise<void> => {
    const id = idIn(of)
    await mine(c, id)
    const { may } = await toldOf(c, id)
    await c.run(sql`DELETE FROM analyses WHERE id = ${id} AND author_id = ${c.who}`)
    tell(c, [c.who, ...may], { names: NAMES })
  },
  likeAnalysis: async (c, of: unknown, on: unknown = true): Promise<Pick<Analysis, 'likedByMe' | 'likeCount'>> => {
    need(c)
    const id = idIn(of), sees = sql`EXISTS (SELECT 1 FROM ${ANALYSES} WHERE x.id = ${id} AND ${seesAnalysis(c)})`
    await c.batch([on ? sql`INSERT INTO marks (what, of_id, by_id, at) SELECT 'analysis-like', ${id}, ${c.who}, ${c.now} WHERE ${sees} ON CONFLICT DO NOTHING` : sql`DELETE FROM marks WHERE what = 'analysis-like' AND of_id = ${id} AND by_id = ${c.who}`, recountAnalyses(sql`id = ${id}`)])
    const [x] = await rows(c, sql`x.id = ${id}`)
    if (!x) throw lost('That comparison')
    tell(c, [x.author_id], { names: ['analysis-likes'] })
    return { likedByMe: !!x.liked, likeCount: x.likes }
  },
  answersTo: async (c, id: unknown): Promise<Analysis[]> => dress(c, await rows(c, and(sql`x.answers = ${idIn(id)}`, unmuted(c, BY)), sql`ORDER BY x.created_at, x.id LIMIT 50`)),
  analysisComments: async (c, of: unknown): Promise<AnalysisComment[]> => {
    const id = idIn(of)
    if (!(await rows(c, sql`x.id = ${id}`)).length) throw lost('That comparison')
    const all = (await c.all<{ id: string; author_id: string; text: string; at_m: number | null; at: number }>(sql`SELECT id, author_id, text, at_m, at FROM analysis_comments WHERE analysis_id = ${id} AND ${shownOf(c, 'analysis_comments', 'author_id')} AND ${unblocked(c, new Sql('author_id', []))} ORDER BY at DESC, id DESC LIMIT 500`)).reverse(), people = await peopleOf(c, all.map((x) => x.author_id))
    return all.flatMap((x) => { const author = people.get(x.author_id); return author ? [{ id: x.id, analysisId: id, author, text: x.text, at: x.at, ...(x.at_m === null ? {} : { atM: x.at_m }), ...(x.author_id === c.who ? { mine: true } : {}) }] : [] })
  },
  commentAnalysis: async (c, of: unknown, said: unknown, atM?: unknown, key?: unknown): Promise<AnalysisComment> => {
    const me = need(c), id = idIn(of), cid = keyed('at', c, key), at = atM === undefined || atM === null ? null : placeIn({ atM }).atM
    const t = text(said, 500, 'Write something first.')
    await limit(c, 'analysis-comment', 120, 36e5)
    await c.batch([sql`INSERT INTO analysis_comments (id, analysis_id, author_id, text, at_m, at) SELECT ${cid}, ${id}, ${c.who}, ${t}, ${at}, ${c.now} WHERE EXISTS (SELECT 1 FROM ${ANALYSES} WHERE x.id = ${id} AND ${seesAnalysis(c)}) ON CONFLICT (id) DO NOTHING`, recountAnalyses(sql`id = ${id}`)])
    const x = await c.one<{ text: string; at_m: number | null; at: number; to_id: string }>(sql`SELECT t.text, t.at_m, t.at, x.author_id AS to_id FROM analysis_comments t JOIN analyses x ON x.id = t.analysis_id WHERE t.id = ${cid} AND t.author_id = ${c.who} AND x.id = ${id}`)
    if (!x) throw lost('That comparison')
    tell(c, [x.to_id, c.who], { names: ['analysis-talk'] })
    return { id: cid, analysisId: id, author: me.user, text: x.text, at: x.at, ...(x.at_m === null ? {} : { atM: x.at_m }), mine: true }
  },
  /** One's own words alone, also where the comparison is not to be seen any more. */
  unsayAnalysis: async (c, word: unknown): Promise<void> => {
    need(c)
    const w = await c.one<{ analysis_id: string }>(sql`DELETE FROM analysis_comments WHERE id = ${idIn(word)} AND author_id = ${c.who} RETURNING analysis_id`)
    if (!w) throw lost('That')
    await c.run(recountAnalyses(sql`id = ${w.analysis_id}`))
    tell(c, [c.who, ...(await c.all<{ id: string }>(sql`SELECT author_id AS id FROM analyses WHERE id = ${w.analysis_id}`)).map((x) => x.id)], { names: ['analysis-talk'] })
  },
} satisfies Table

/** For people/reports.ts: one comment as the reader has it before them. */
export const saidUnder = (c: Ctx, id: string): Promise<{ id: string; by: string; text: string } | null> => c.one(sql`SELECT w.id, w.author_id AS "by", w.text FROM ${ANALYSES} JOIN analysis_comments w ON w.analysis_id = x.id WHERE w.id = ${id} AND ${seesAnalysis(c)} AND ${shownOf(c, 'w', 'author_id')} AND ${unblocked(c, new Sql('w.author_id', []))} AND ${stays(new Sql('w.author_id', []))}`)
