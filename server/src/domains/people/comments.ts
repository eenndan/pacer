// The words under a lap. A comment with a place (community/api/places.ts) is the same row: `commentsOf` and `writeComment` answer for both.
import { meanwhile } from '../../../../web/src/social/meanwhile'
import { COMMENT_MAX, KEY_RE, UNDO_S, type Comment, type User } from '../../../../web/src/social/contracts'
import { matches } from '../../../../web/src/social/maths'
import { handlesIn } from '../../../../web/src/social/mention'
import { plainText } from '../../../../web/src/social/outside'
import type { Reacted, Reaction } from '../../../../web/src/community/types'
import { readDrawing, type Drawing, type Shape } from '../../../../web/src/compare/drawing'
import { type Ctx, cursorIn, cursorOf, lost, mayNot, need, newId, no } from '../../ctx'
import { peopleOf, unseenOn, userFor, userOf, type UserRow } from '../../dress'
import { offered } from '../../finds'
import { limit } from '../../limit'
import { whoSee } from '../../hears'
import { tell } from '../../live'
import { say } from '../../news'
import { reach, seesLap, unblocked, unmuted } from '../../see'
import { and, list, sql, Sql } from '../../sql'
import type { Order, CommentPage } from '../../../../web/src/community/types'
import type { SocialPart } from '../table'

interface Named { handle: string; user: Pick<User, 'id' | 'handle' | 'name'> }
interface Row { id: string; lap_id: string; author_id: string; text: string; created_at: number; edited_at: number | null; at_m: number | null; to_m: number | null; vs: string | null; drawing: string | null; reply_to: string | null; mentions: string | null; answered: number; likes: number; hidden_at: number | null; gone_with: string | null; liked: number; lap_by: string }
export const text = (v: unknown, line = 'That could not be read.'): string => { if (typeof v !== 'string' || v.length > 8000) throw no(line); return v }
/** There for everybody: not deleted, not hidden, and what it answers neither. */
const THERE = (x: string): string => `${x}.gone_at IS NULL AND ${x}.hidden_at IS NULL AND (${x}.reply_to IS NULL OR EXISTS (SELECT 1 FROM comments o WHERE o.id = ${x}.reply_to AND o.gone_at IS NULL AND o.hidden_at IS NULL))`
/** A piece of a batch, after what changed them: how many comments these laps have. `of`: about `laps`. */
export const recountComments = (of: Sql): Sql => sql`UPDATE laps SET comments = (SELECT COUNT(*) FROM comments x WHERE x.lap_id = laps.id AND ${new Sql(THERE('x'), [])}) WHERE ${of}`

/** Comments the reader may see, oldest first. An answer is there while what it answers is. */
const ofLap = (c: Ctx, where: Sql, end: Sql): Sql => {
  const sees = (x: string) => and(new Sql(`${x}.gone_at IS NULL`, []), sql`(${new Sql(`${x}.hidden_at`, [])} IS NULL OR ${new Sql(`${x}.author_id`, [])} = ${c.who})`, unblocked(c, new Sql(`${x}.author_id`, [])))
  return sql`SELECT x.*, l.author_id AS lap_by, EXISTS (SELECT 1 FROM marks WHERE what = 'comment-like' AND of_id = x.id AND by_id = ${c.who}) AS liked
    FROM comments x JOIN laps l ON l.id = x.lap_id WHERE ${where} AND ${seesLap(c)} AND ${sees('x')} AND (x.reply_to IS NULL OR EXISTS (SELECT 1 FROM comments o WHERE o.id = x.reply_to AND ${sees('o')})) ${end}`
}
const rows = async (c: Ctx, where: Sql): Promise<Row[]> => (await c.all<Row>(ofLap(c, where, sql`ORDER BY x.created_at DESC, x.id DESC LIMIT 2000`))).reverse()
/** What was felt about these ('comment:<id>', 'message:<id>', 'story:<id>'), by the same names; none: not in it. */
export async function reactedTo(c: Ctx, of: Iterable<string>): Promise<Map<string, Reacted>> {
  const out = new Map<string, Reacted>()
  for (const r of await c.all<{ of_id: string; what: Reaction; n: number; mine: number }>(sql`SELECT r.of_id, r.what, COUNT(*) AS n, MAX(r.by_id = ${c.who}) AS mine FROM reactions r JOIN users u ON u.id = r.by_id
    WHERE r.of_id IN ${list(of)} AND u.banned_at IS NULL AND ${unblocked(c, new Sql('r.by_id', []))} GROUP BY r.of_id, r.what`)) {
    const at = out.get(r.of_id) ?? { counts: {} }
    at.counts[r.what] = r.n
    if (r.mine) at.mine = r.what
    out.set(r.of_id, at)
  }
  return out
}
async function shown(c: Ctx, all: readonly Row[]): Promise<Comment[]> {
  if (!all.length) return []
  const named = new Map(all.map((r) => [r.id, r.mentions ? JSON.parse(r.mentions) as Named[] : []])), vs = [...new Set(all.flatMap((r) => r.vs ?? []))]
  const [people, felt, laps] = await Promise.all([peopleOf(c, [...all.map((r) => r.author_id), ...[...named.values()].flat().map((m) => m.user.id)]), reactedTo(c, all.map((r) => `comment:${r.id}`)),
    vs.length ? c.all<{ id: string }>(sql`SELECT l.id FROM laps l WHERE l.id IN ${list(vs)} AND ${seesLap(c)}`) : []])
  const there = new Set(laps.map((l) => l.id))
  return all.flatMap((r): Comment[] => {
    const author = people.get(r.author_id), reacted = felt.get(`comment:${r.id}`)
    if (!author) return []
    const mentions = named.get(r.id)!.flatMap(({ handle, user }) => { const u = people.get(user.id); return u ? [{ handle, user: { id: u.id, handle: u.handle, name: u.name } }] : [] })
    return [{ id: r.id, postId: r.lap_id, author, text: r.text, createdAt: r.created_at, ...(r.at_m === null ? {} : { atM: r.at_m }), ...(r.to_m === null ? {} : { toM: r.to_m }), ...(r.reply_to ? { replyTo: r.reply_to } : {}), ...(mentions.length ? { mentions } : {}),
      ...(r.edited_at ? { editedAt: r.edited_at } : {}), ...(r.likes ? { likeCount: r.likes } : {}), ...(r.liked ? { likedByMe: true } : {}), ...(r.vs && there.has(r.vs) ? { vs: r.vs } : {}), ...(r.answered ? { answered: true as const } : {}),
      ...(reacted ? { reacted } : {}), ...(r.drawing ? { drawing: JSON.parse(r.drawing) as Drawing } : {}) }]
  })
}
const row = async (c: Ctx, id: unknown): Promise<Row> => { const r = (await rows(c, sql`x.id = ${text(id)}`))[0]; if (!r) throw lost('That comment'); return r }
/** One the reader may see, or 'not-found'. */
export const commentAt = async (c: Ctx, id: unknown): Promise<Comment> => { const a = (await shown(c, [await row(c, id)]))[0]; if (!a) throw lost('That comment'); return a }

const lapOf = async (c: Ctx, id: unknown): Promise<{ id: string; author_id: string; length: number }> => {
  const l = await c.one<{ id: string; author_id: string; length: number }>(sql`SELECT l.id, l.author_id, json_extract(d.trace, '$.lengthM') AS length FROM laps l JOIN lap_data d ON d.lap_id = l.id WHERE l.id = ${text(id)} AND ${seesLap(c)}`)
  if (!l) throw lost('That lap')
  return l
}
/** All of a lap's, oldest first, answers among them (`replyTo`). */
export async function commentsOf(c: Ctx, lapId: unknown): Promise<Comment[]> {
  const l = await lapOf(c, lapId)
  return shown(c, await rows(c, sql`x.lap_id = ${l.id}`))
}

/** Of so many comments on a lap all are sent, as ever; of more a page of threads at a time (SRV-75), each with its answers: `TOPS`, or fewer where they were answered a lot. */
const WHOLE = 200, TOPS = 40, ANSWERS = 160
/** How each order goes on after a row of it. */
const ORDERS: Record<Order, { by: Sql; after: (at: (string | number)[]) => Sql; of: (r: Row & { worth: number }) => (string | number)[] }> = {
  top: { by: sql`x.worth DESC, x.created_at DESC, x.id DESC`, after: ([w, t, id]) => sql`x.worth <= ${w} AND (x.worth, x.created_at, x.id) < (${w}, ${t}, ${id})`, of: (r) => [r.worth, r.created_at, r.id] },
  new: { by: sql`x.created_at DESC, x.id DESC`, after: ([, t, id]) => sql`x.created_at <= ${t} AND (x.created_at, x.id) < (${t}, ${id})`, of: (r) => [0, r.created_at, r.id] },
  // Those of a place first, along the lap; then what is of the whole lap. (1e12: as the index comments_along has it.)
  lap: { by: sql`COALESCE(x.at_m, 1e12), x.created_at DESC, x.id DESC`, after: ([m, t, id]) => sql`COALESCE(x.at_m, 1e12) >= ${m} AND (COALESCE(x.at_m, 1e12) > ${m} OR (x.created_at, x.id) < (${t}, ${id}))`, of: (r) => [r.at_m ?? 1e12, r.created_at, r.id] },
}
/** How many there are on a lap, as everybody has it: which way to ask. */
const manyOn = async (c: Ctx, lap: string): Promise<number> => (await c.one<{ n: number }>(sql`SELECT comments AS n FROM laps WHERE id = ${lap}`))?.n ?? 0
/** What this reader does not see of them. */
const missing = async (c: Ctx, lap: string): Promise<number> => (await c.one<{ n: number }>(sql`SELECT ${unseenOn(c, new Sql('l.id', []), new Sql('l.comments', []))} AS n FROM laps l WHERE l.id = ${lap}`))?.n ?? 0
/** A lap's comments: all of them, the oldest first, or where there are many a page of threads in an order. `also`: one that has to be there (a link to it, a pin), with its thread. */
export async function threadOf(c: Ctx, lapId: unknown, order: unknown, cursor: unknown, also?: unknown): Promise<CommentPage> {
  const l = await lapOf(c, lapId), in_ = order ?? 'top'
  if (typeof in_ !== 'string' || !Object.hasOwn(ORDERS, in_)) throw no('There is no such order.')
  const by = ORDERS[in_ as Order], at = cursorIn(cursor as string, 3), n = await manyOn(c, l.id)
  if (!at && n <= WHOLE) { const items = await shown(c, await rows(c, sql`x.lap_id = ${l.id}`)); return { items, total: items.length, next: null } }
  const ask = also === undefined || also === null || at ? null : text(also)
  const [tops, unseen, one] = await Promise.all([c.all<Row & { worth: number }>(ofLap(c, and(sql`x.lap_id = ${l.id} AND x.reply_to IS NULL`, at && by.after(at)), sql`ORDER BY ${by.by} LIMIT ${TOPS + 1}`)), missing(c, l.id),
    ask === null ? [] : c.all<Row & { worth: number }>(ofLap(c, sql`x.lap_id = ${l.id} AND x.id IN (SELECT COALESCE(reply_to, id) FROM comments WHERE id = ${ask})`, sql``))])
  const page = tops.slice(0, TOPS), below = await rows(c, sql`+x.lap_id = ${l.id} AND x.reply_to IN ${list([...one, ...page].map((r) => r.id))}`), of = new Map<string, number>()
  for (const r of below) of.set(r.reply_to!, (of.get(r.reply_to!) ?? 0) + 1)
  // Where a few were answered by hundreds the page is of fewer threads, never of a part of one.
  let k = 0
  for (let sum = 0; k < page.length && (k === 0 || sum + (of.get(page[k]!.id) ?? 0) <= ANSWERS); k++) sum += of.get(page[k]!.id) ?? 0
  const on = [...one.filter((r) => !page.slice(0, k).some((p) => p.id === r.id)), ...page.slice(0, k)], ids = new Set(on.map((r) => r.id)), last = page[k - 1]
  return { items: await shown(c, [...on, ...below.filter((r) => ids.has(r.reply_to!))]), total: n - unseen, next: last && tops.length > k ? cursorOf(...by.of(last)) : null }
}
/** What the lap itself and a card show of them: all, or where there are many those worth the most, those of a place worth the most, and what its driver and the reader said of places. */
export async function gistOf(c: Ctx, lapId: unknown): Promise<Omit<CommentPage, 'next'>> {
  const l = await lapOf(c, lapId), n = await manyOn(c, l.id)
  if (n <= WHOLE) { const items = await shown(c, await rows(c, sql`x.lap_id = ${l.id}`)); return { items, total: items.length } }
  const tops = (where: Sql, most: number): Promise<Row[]> => c.all<Row>(ofLap(c, and(sql`x.lap_id = ${l.id} AND x.reply_to IS NULL`, where), sql`ORDER BY ${ORDERS.top.by} LIMIT ${most}`))
  const [best, placed, own, unseen] = await Promise.all([tops(sql`1`, 20), tops(sql`x.at_m IS NOT NULL`, 60), tops(sql`x.at_m IS NOT NULL AND x.author_id IN (${l.author_id}, ${c.who})`, 100), missing(c, l.id)])
  return { items: await shown(c, [...new Map([...best, ...placed, ...own].map((r) => [r.id, r])).values()].sort((a, b) => a.created_at - b.created_at || (a.id < b.id ? -1 : 1))), total: n - unseen }
}

const said = (v: unknown): string => { const s = plainText(text(v, `A comment is 1 to ${COMMENT_MAX} characters.`)); if (!s || s.length > COMMENT_MAX) throw no(`A comment is 1 to ${COMMENT_MAX} characters.`); return s }
/** Whom a text names: those in `was` as they were meant, anybody else as of now. */
export async function namesIn(c: Ctx, s: string, was: readonly Named[] = []): Promise<Named[]> {
  const handles = handlesIn(s), ask = handles.filter((h) => !was.some((n) => n.handle === h))
  const found = ask.length ? await c.all<UserRow>(sql`SELECT ${userFor(c)} FROM users WHERE handle IN ${list(ask)} AND banned_at IS NULL AND ${unblocked(c, new Sql('users.id', []))}`) : []
  return handles.flatMap((handle) => { const u = found.find((x) => x.handle === handle); return was.find((n) => n.handle === handle) ?? (u ? { handle, user: { id: u.id, handle: u.handle, name: u.name } } : []) })
}
/** A drawing with nothing in it but what a drawing has. */
export function cleanDrawing(v: unknown): Drawing {
  const d = readDrawing(v)
  if (!d) throw no("That drawing can't be kept.")
  const pt = (p: readonly [number, number]) => [p[0], p[1]] as const
  const shape = (s: Shape): Shape => (s.k === 'text' ? { k: s.k, at: pt(s.at), s: plainText(s.s), c: s.c } : s.k === 'circle' ? { k: s.k, at: pt(s.at), rx: s.rx, ry: s.ry, c: s.c } : { k: s.k, p: s.p.map(pt), c: s.c, w: s.w })
  return { v: 1, at: d.at, layers: d.layers.map((l) => ({ postId: l.postId, clipS: l.clipS, shapes: l.shapes.map(shape) })), holdS: d.holdS }
}

/** Who hears of a comment: the lap's driver, else whom it answers, else whom it names. One item a person, whatever they are of these (`key` is the comment). */
/** Who hears of it: not whose account is closed for good, of whom only the place is left (leave.ts). */
const told = (names: readonly Named[]): string[] => names.map((n) => n.user.id).filter((u) => u !== 'gone')
const heard = (x: { id: string; lap_id: string; lap_by: string; author_id: string }, top: string | null, names: readonly Named[]): ['comment' | 'reply' | 'mention', string][] => {
  const to = new Map<string, 'comment' | 'reply' | 'mention'>([[x.lap_by, 'comment']])
  for (const [kind, id] of [...(top ? [['reply', top] as const] : []), ...told(names).map((n) => ['mention', n] as const)]) if (!to.has(id)) to.set(id, kind)
  to.delete(x.author_id)
  return [...to].map(([id, kind]) => [kind, id])
}
const tellOf = (c: Ctx, x: { id: string; lap_id: string; author_id: string }, to: ['comment' | 'reply' | 'mention', string][], at: number): Sql[] => to.map(([kind, id]) => say(c, { to: id, kind, key: `comment:${x.id}`, at, who: x.author_id, data: { lap: x.lap_id, comment: x.id } }))
/** Where the comment did not come about after all (its lap closed in between), nobody hears of it. */
const orNot = (id: string): Sql => sql`DELETE FROM news WHERE key = ${`comment:${id}`} AND NOT EXISTS (SELECT 1 FROM comments WHERE id = ${id} AND gone_at IS NULL)`

export interface At { atM?: number; toM?: number; vs?: string; drawing?: unknown }
export async function writeComment(c: Ctx, lapId: unknown, words: unknown, at: At = {}, key?: unknown, replyTo?: unknown): Promise<Comment> {
  const me = need(c).id
  if (key !== undefined && key !== null && !(typeof key === 'string' && KEY_RE.test(key))) throw no("That request can't be told from another.")
  if (!at || typeof at !== 'object') throw no("That place isn't on this lap.")
  const id = newId('c', c, (key as string | undefined) ?? undefined), lap = await lapOf(c, lapId)
  // Asked again after the driver closed the comments, it is still answered with what it made.
  if (key && (await c.one(sql`SELECT 1 FROM comments WHERE id = ${id} AND author_id = ${me}`))) return commentAt(c, id)
  const s = said(words), { atM, toM, vs } = at, drawing = at.drawing ? cleanDrawing(at.drawing) : null, answers = replyTo ?? undefined
  const to = answers === undefined ? null : await row(c, answers), top = to?.reply_to ?? to?.id ?? null
  if (to && (to.lap_id !== lap.id || atM !== undefined)) throw no('A reply is on the lap of what it answers, and about nothing else.')
  if (atM !== undefined && !(typeof atM === 'number' && atM >= 0 && atM <= lap.length)) throw no("That place isn't on this lap.")
  if (toM !== undefined && !(typeof toM === 'number' && atM !== undefined && toM > atM && toM <= lap.length)) throw no('A stretch ends after it begins, and not over the line.')
  await reach(c, lap.author_id, 'comments')
  if (vs !== undefined) await lapOf(c, vs)
  await limit(c, 'comment', 120, 36e5)
  const names = await namesIn(c, s), m1 = (m: number | undefined) => (m === undefined ? null : Math.round(m * 10) / 10), x = { id, lap_id: lap.id, lap_by: lap.author_id, author_id: me }
  const topBy = top === null ? null : top === to!.id ? to!.author_id : (await c.one<{ author_id: string }>(sql`SELECT author_id FROM comments WHERE id = ${top}`))?.author_id ?? null, to_ = heard(x, topBy, names)
  // Counted by one where it is about to come (THERE), not from all that were said there.
  const free = sql`${seesLap(c)} AND (${top} IS NULL OR EXISTS (SELECT 1 FROM comments WHERE id = ${top} AND gone_at IS NULL))`
  await c.batch([
    sql`UPDATE laps AS l SET comments = l.comments + 1 WHERE l.id = ${lap.id} AND ${free} AND NOT EXISTS (SELECT 1 FROM comments WHERE id = ${id} OR (id = ${top} AND hidden_at IS NOT NULL))`,
    sql`INSERT INTO comments (id, lap_id, author_id, text, created_at, at_m, to_m, vs, drawing, reply_to, mentions) SELECT ${id}, l.id, ${me}, ${s}, ${c.now}, ${m1(atM)}, ${m1(toM)}, ${vs ?? null}, ${drawing && JSON.stringify(drawing)}, ${top}, ${names.length ? JSON.stringify(names) : null}
      FROM laps l WHERE l.id = ${lap.id} AND ${free} ON CONFLICT (id) DO NOTHING`,
    ...tellOf(c, x, to_, c.now), orNot(id)])
  tell(c, await whoSee(c, lap.id, to_.map(([, u]) => u)), { names: ['comments', 'activity'] })
  tell(c, [me], { names: ['comments'] })
  return commentAt(c, id)
}

/** `began`: what stood there as it was begun to be written anew (meanwhile.ts). */
async function changeComment(c: Ctx, id: unknown, words: unknown, began: unknown): Promise<Comment> {
  const me = need(c).id, was = await row(c, id), s = said(words)
  if (was.author_id !== me) throw mayNot('Only its writer can change a comment.')
  if (was.hidden_at) throw mayNot('This comment was taken out of sight, and stays as it is.')
  await reach(c, was.lap_by, 'comments')
  if (s === was.text) return commentAt(c, id)
  if (began !== undefined && began !== null) meanwhile({ text: s, was: { text: String(began) } }, { text: was.text }, { text: 'the comment' })
  await limit(c, 'comment', 120, 36e5)
  const names = await namesIn(c, s, was.mentions ? JSON.parse(was.mentions) as Named[] : []), key = `comment:${was.id}`, now = told(names).filter((u) => u !== me)
  const [done] = await c.batch([
    sql`UPDATE comments SET text = ${s}, edited_at = ${c.now}, mentions = ${names.length ? JSON.stringify(names) : null} WHERE id = ${was.id} AND author_id = ${me} AND gone_at IS NULL AND text = ${was.text}`,
    sql`DELETE FROM news WHERE key = ${key} AND kind = 'mention' AND user_id NOT IN ${list(now)}`,
    ...tellOf(c, was, now.map((u) => ['mention', u]), c.now), orNot(was.id)])
  // Another device was quicker by a moment: decided anew, from what stands now.
  if (!done && (await row(c, id)).text !== was.text) return changeComment(c, id, words, began)
  tell(c, [me, ...await whoSee(c, was.lap_id, [was.lap_by, ...now])], { names: ['comments', 'activity'] })
  return commentAt(c, id)
}

/** How many names are offered while one is typed. */
const OFFERED = 5
export const social = {
  comments: (c, lapId) => commentsOf(c, lapId),
  comment: (c, lapId, words, atM, key, replyTo) => writeComment(c, lapId, words, { atM: atM ?? undefined }, key, replyTo),
  editComment: (c, id, words, began) => changeComment(c, id, words, began),
  /** Its answers go with it: they are there while it is. `gone_with`: who may bring it back. */
  deleteComment: async (c, id) => {
    const me = need(c).id, was = await row(c, id)
    if (was.author_id !== me && was.lap_by !== me) throw mayNot("Only its writer, or the lap's author, can delete a comment.")
    // Less itself and its answers, as many as are there yet.
    await c.batch([sql`UPDATE laps SET comments = comments - (SELECT COUNT(*) FROM comments x WHERE (x.id = ${was.id} OR x.reply_to = ${was.id}) AND ${new Sql(THERE('x'), [])}) WHERE id = ${was.lap_id}`,
      sql`UPDATE comments SET gone_at = ${c.now}, gone_with = ${me} WHERE id = ${was.id} AND gone_at IS NULL`,
      sql`DELETE FROM news WHERE key IN (SELECT 'comment:' || id FROM comments WHERE id = ${was.id} OR reply_to = ${was.id})`])
    tell(c, [me, ...await whoSee(c, was.lap_id, [was.lap_by, was.author_id])], { names: ['comments', 'activity'] })
  },
  restoreComment: async (c, id) => {
    const me = need(c).id, of = text(id), line = lost('That comment')
    const back = await c.all<Row & { gone_at: number | null }>(sql`SELECT x.*, l.author_id AS lap_by, 0 AS liked FROM comments x JOIN laps l ON l.id = x.lap_id WHERE (x.id = ${of} OR (x.reply_to = ${of} AND x.gone_at IS NULL)) AND x.hidden_at IS NULL AND ${seesLap(c)} ORDER BY x.reply_to IS NOT NULL, x.created_at DESC LIMIT 60`)
    const was = back.find((x) => x.id === of)
    // Asked again, for the answer was lost: it is back already.
    const isBack = (x: { gone_at: number | null } | null | undefined): boolean => !!x && x.gone_at === null && !!was && (was.author_id === me || was.lap_by === me)
    if (isBack(was)) return commentAt(c, of)
    // Not deleted by the reader: nothing is told of it anew.
    if (!was || was.gone_with !== me) throw line
    const top = was.reply_to ? (await c.one<{ author_id: string }>(sql`SELECT author_id FROM comments WHERE id = ${was.reply_to}`))?.author_id ?? null : null
    const [n] = await c.batch([
      sql`UPDATE comments SET gone_at = NULL, gone_with = NULL WHERE id = ${of} AND gone_with = ${me} AND gone_at >= ${c.now - UNDO_S * 1000} AND (reply_to IS NULL OR EXISTS (SELECT 1 FROM comments o WHERE o.id = comments.reply_to AND o.gone_at IS NULL))`,
      recountComments(sql`id = ${was.lap_id}`),
      // What it told, and its answers told, is told again as of then.
      ...back.flatMap((x) => tellOf(c, x, heard(x, x.id === of ? top : was.author_id, x.mentions ? JSON.parse(x.mentions) as Named[] : []), x.created_at)),
      sql`DELETE FROM news WHERE key IN (SELECT 'comment:' || x.id FROM comments x WHERE (x.id = ${of} OR x.reply_to = ${of}) AND EXISTS (SELECT 1 FROM comments o WHERE o.id = ${of} AND o.gone_at IS NOT NULL))`])
    if (!n) { if (isBack(await c.one<{ gone_at: number | null }>(sql`SELECT gone_at FROM comments WHERE id = ${of}`))) return commentAt(c, of); throw line }
    tell(c, [me, ...await whoSee(c, was.lap_id, [was.lap_by, was.author_id])], { names: ['comments', 'activity'] })
    return commentAt(c, of)
  },
  likeComment: async (c, id, on = true) => {
    const me = need(c).id, was = await row(c, id)
    if (on) await limit(c, 'like', 600, 36e5)
    const is = sql`EXISTS (SELECT 1 FROM marks WHERE what = 'comment-like' AND of_id = ${was.id} AND by_id = ${me})`
    await c.batch([sql`UPDATE comments SET likes = likes + ${on ? 1 : -1} WHERE id = ${was.id} AND ${on ? sql`gone_at IS NULL AND NOT ${is}` : is}`,
      on ? sql`INSERT INTO marks (what, of_id, by_id, at) SELECT 'comment-like', id, ${me}, ${c.now} FROM comments WHERE id = ${was.id} AND gone_at IS NULL ON CONFLICT DO NOTHING` : sql`DELETE FROM marks WHERE what = 'comment-like' AND of_id = ${was.id} AND by_id = ${me}`])
    const r = await c.one<{ likes: number }>(sql`SELECT likes FROM comments WHERE id = ${was.id}`)
    return { likedByMe: !!on, likeCount: r?.likes ?? 0 }
  },
  /** Out of those the reader follows, and who are found so by a search (finds.ts): some of them, never all looked through. */
  mentionable: async (c, words) => {
    if (!c.me) return []
    const q = text(words).slice(0, 60), may = and(sql`banned_at IS NULL`, sql`id <> ${c.who}`, unblocked(c, new Sql('users.id', [])), unmuted(c, new Sql('users.id', []))), people = (w: Sql) => c.all<UserRow>(sql`SELECT ${userFor(c)} FROM users WHERE ${w}`)
    const [mine, others] = await Promise.all([people(sql`id IN (SELECT to_id FROM ties WHERE kind = 'follow' AND by_id = ${c.who}) AND ${may} LIMIT 2000`),
      offered(c, q, sql`EXISTS (SELECT 1 FROM users WHERE users.id = x.id AND ${may})`, 40).then((ids) => people(sql`id IN ${list(ids)} AND ${may}`))])
    const mineIds = new Set(mine.map((u) => u.id)), all = new Map([...mine, ...others].map((u) => [u.id, u]))
    return [...all.values()].flatMap((u) => { const m = Math.max(matches(u.handle, q), matches(u.name, q)); return m ? [{ u, m }] : [] })
      .sort((a, b) => +mineIds.has(b.u.id) - +mineIds.has(a.u.id) || b.m - a.m || a.u.name.localeCompare(b.u.name)).slice(0, OFFERED).map(({ u }) => userOf(u))
  },
} satisfies SocialPart
