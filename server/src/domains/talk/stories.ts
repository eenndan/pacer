// Stories and highlights (community.md §4.8): a day, unless a highlight of their author holds them. Whether one is over is judged when it is read.
import { joined, meanwhile } from '../../../../web/src/social/meanwhile'
import { STORY_MS, type Ring, type Attach, type Attached, type Highlight, type Reacted, type Story, type StoryBody, type StoryRing } from '../../../../web/src/community/types'
import { lost, mayNot, need, newId, no, type Ctx } from '../../ctx'
import { factsOf, peopleOf, personAt } from '../../dress'
import { readOf, wrote } from '../../health'
import { limit } from '../../limit'
import { tell } from '../../live'
import { cut, seesLap, stays, unblocked } from '../../see'
import { list, sql, type Sql } from '../../sql'
import { first, near, type Row as Seats } from '../../../../web/src/stories/near'
import type { Table } from '../table'
import { attached } from './attach'
import { attachIn, idIn, keyIn, obj, oneOf, reaction, text } from './given'
import { react, reactedTo } from './reacted'

const RINGS = 40, SHOWN = 200, A_DAY = 30, SHELVES = 30, KEPT = 100, SOME = 20
interface Row { id: string; by_id: string; at: number; until: number; body: string; views: number }
interface Body { attach?: Attach; words?: string; poll?: { ask: string; a: Attach; b: Attach } }
/** In a highlight of whoever posted it. `s`: a row of stories. */
const held = sql`EXISTS (SELECT 1 FROM highlights h, json_each(h.stories) j WHERE h.by_id = s.by_id AND j.value = s.id)`
/** One hidden by staff is its author's alone. */
const there = (c: Ctx): Sql => sql`(s.hidden_at IS NULL OR s.by_id = ${c.who}) AND ${unblocked(c, sql`s.by_id`)}`
/** By its own address: also one that is over, by its author or out of a highlight. */
const seen = (c: Ctx): Sql => sql`${there(c)} AND (s.until > ${c.now} OR s.by_id = ${c.who} OR ${held})`

/** Those whose laps are gone are left out. */
async function dressed(c: Ctx, rows: readonly Row[]): Promise<Story[]> {
  if (!rows.length) return []
  const bodies = rows.map((r) => JSON.parse(r.body) as Body), ids = rows.map((r) => r.id), refs = bodies.flatMap((b) => (b.poll ? [b.poll.a, b.poll.b] : [b.attach!]))
  const [people, shown, reacted, looked, votes] = await Promise.all([
    peopleOf(c, rows.map((r) => r.by_id)), attached(c, refs), reactedTo(c, ids.map((id) => `story:${id}`)),
    c.me ? c.all<{ story_id: string; vote: 0 | 1 | null }>(sql`SELECT story_id, vote FROM story_seen WHERE user_id = ${c.who} AND story_id IN ${list(ids)}`) : [],
    bodies.some((b) => b.poll) ? c.all<{ story_id: string; vote: 0 | 1; n: number }>(sql`SELECT story_id, vote, COUNT(*) AS n FROM story_seen v WHERE vote IS NOT NULL AND story_id IN ${list(rows.flatMap((r, i) => (bodies[i]!.poll ? r.id : [])))} AND ${unblocked(c, sql`v.user_id`)} GROUP BY story_id, vote`) : [],
  ])
  const saw = new Map(looked.map((l) => [l.story_id, l.vote]))
  let i = 0
  return rows.flatMap((r, n): Story[] => {
    const b = bodies[n]!, [x, y] = shown.slice(i, (i += b.poll ? 2 : 1)) as [Attached, Attached], author = people.get(r.by_id), own = r.by_id === c.who, mine = saw.get(r.id) ?? undefined, does = reacted.get(`story:${r.id}`)
    if (!author || x.gone || (b.poll && y.gone)) return []
    const of = (side: 0 | 1): number => votes.find((v) => v.story_id === r.id && v.vote === side)?.n ?? 0
    // How the others voted is not told before one has.
    const body: StoryBody = b.poll ? { kind: 'poll', ask: b.poll.ask, a: x, b: y, ...(own || mine !== undefined ? { votes: [of(0), of(1)] } : {}), ...(mine === undefined ? {} : { mine }) } : { kind: 'attach', attach: x, ...(b.words ? { words: b.words } : {}) }
    return [{ id: r.id, author, at: r.at, until: r.until, body, ...(own || saw.has(r.id) ? { seen: true } : {}), ...(own ? { mine: true, views: r.views } : {}), ...(does ? { reacted: does } : {}) }]
  })
}
/** For people/reports.ts: whose it is and what it says, for whoever sees it. */
export async function storyAt(c: Ctx, id: string): Promise<{ id: string; by: string; text: string }> {
  const r = await c.one<Row>(sql`SELECT * FROM stories s WHERE id = ${id} AND ${seen(c)}`), b = r && JSON.parse(r.body) as Body
  if (!b) throw lost('That story')
  return { id, by: r!.by_id, text: b.words ?? b.poll?.ask ?? '' }
}
interface Head extends Pick<Story, 'id' | 'author' | 'at' | 'until' | 'seen' | 'mine'> { /** Their own laps in it, for `records`. */ own: string[]; record?: boolean }
/** Of each no more than that it is there, for a row of them: `dressed` leaves out the same ones. Of a lap it is asked only whether the reader sees it, not what it is. */
async function heads(c: Ctx, rows: readonly Row[]): Promise<Head[]> {
  if (!rows.length) return []
  const bodies = rows.map((r) => JSON.parse(r.body) as Body), refs = bodies.map((b) => (b.poll ? [b.poll.a, b.poll.b] : [b.attach!])), lapsIn = (a: Attach): string[] | null => (a.kind === 'lap' ? [a.postId] : a.kind === 'compare' ? [a.a, a.b] : null)
  const [people, laps, looked, others] = await Promise.all([
    peopleOf(c, rows.map((r) => r.by_id)),
    // A lap out of a file is by whom the file names, who is no account.
    c.all<{ id: string; by: string | null }>(sql`SELECT l.id, CASE WHEN l.said_by IS NULL THEN l.author_id END AS by FROM laps l WHERE l.id IN ${list(new Set(refs.flat().flatMap((a) => lapsIn(a) ?? [])))} AND ${seesLap(c)} AND (l.said_by IS NOT NULL OR ${stays(sql`l.author_id`)})`),
    c.me ? c.all<{ story_id: string }>(sql`SELECT story_id FROM story_seen WHERE user_id = ${c.who} AND story_id IN ${list(rows.map((r) => r.id))}`) : [],
    // Whatever else can be sent along has rules of its own (attach.ts): few stories show it.
    attached(c, refs.flat().filter((a) => !lapsIn(a)), true),
  ])
  const by = new Map(laps.map((l) => [l.id, l.by])), saw = new Set(looked.map((l) => l.story_id)), whole = new Map(others.map((x) => [x.ref, x]))
  return rows.flatMap((r, n): Head[] => {
    const author = people.get(r.by_id), mine = r.by_id === c.who, all = refs[n]!, own: string[] = []
    let record = false
    if (!author || !all.every((a) => { const l = lapsIn(a); return l ? l.every((id) => by.has(id)) : !whole.get(a)!.gone })) return []
    if (!bodies[n]!.poll) {
      const l = lapsIn(all[0]!), x = whole.get(all[0]!)
      if (l) own.push(...l.filter((id) => by.get(id) === r.by_id))
      else if (x && !x.gone) record = x.laps.some((p) => p.author.id === r.by_id && p.toRecordS === 0)
    }
    return [{ id: r.id, author, at: r.at, until: r.until, ...(mine || saw.has(r.id) ? { seen: true } : {}), ...(mine ? { mine: true } : {}), own, record }]
  })
}
/** As `ringOf` tells of them. A record that stands is a lap that is nothing off the record. */
async function ringsOf(c: Ctx, all: readonly Head[]): Promise<Ring[]> {
  const ids = new Set(all.flatMap((s) => (s.seen ? [] : s.own))), first = new Set(ids.size ? (await factsOf(c, sql`l.id IN ${list(ids)}`)).flatMap((l) => (l.toRecordS === 0 ? l.id : [])) : [])
  return ringed(c, all).map(({ author, stories, unseen }) => ({ author, count: stories.length, unseen, ...(stories[0]!.mine ? { mine: true as const } : {}), ...(stories.some((s) => !s.seen && (s.record || s.own.some((id) => first.has(id)))) ? { record: true as const } : {}) }))
}
/** Its two laps, for study/laid.ts: whoever sees the story. */
export async function pairOf(c: Ctx, id: string): Promise<{ by: string[]; on: string; lap: string } | null> {
  const r = await c.one<Row>(sql`SELECT * FROM stories s WHERE id = ${id} AND ${seen(c)}`), a = r && (JSON.parse(r.body) as Body).attach
  return a?.kind === 'compare' ? { by: [r!.by_id], on: a.b, lap: a.a } : null
}
async function story(c: Ctx, id: unknown): Promise<Story> {
  const r = await c.one<Row>(sql`SELECT * FROM stories s WHERE id = ${idIn(id)} AND ${seen(c)}`), s = r && (await dressed(c, [r]))[0]
  if (!s) throw lost('That story')
  return s
}
async function shelves(c: Ctx, by: string): Promise<Highlight[]> {
  const all = await c.all<{ id: string; title: string; stories: string }>(sql`SELECT id, title, stories FROM highlights WHERE by_id = ${by} ORDER BY at, id LIMIT ${SHELVES}`), of = all.map((h) => JSON.parse(h.stories) as string[])
  if (!all.length) return []
  const got = new Map((await dressed(c, await c.all<Row>(sql`SELECT * FROM stories s WHERE id IN ${list(new Set(of.flat()))} AND by_id = ${by} AND ${there(c)}`))).map((s) => [s.id, s]))
  return all.map((h, i) => ({ id: h.id, title: h.title, stories: of[i]!.flatMap((id) => got.get(id) ?? []), ...(by === c.who ? { mine: true } : {}) }))
}
/** Followers with a page open; of a lap that is one's own alone, or that staff hid, one's own page alone. */
const announce = async (c: Ctx, body: Body): Promise<void> => {
  const ids = (body.poll ? [body.poll.a, body.poll.b] : [body.attach!]).flatMap((a) => (a.kind === 'lap' ? [a.postId] : a.kind === 'compare' ? [a.a, a.b] : []))
  if (ids.length && await c.one(sql`SELECT 1 FROM laps WHERE id IN ${list(ids)} AND (visibility = 'private' OR hidden_at IS NOT NULL OR kept_by IS NOT NULL)`)) return tell(c, [c.who], { names: ['stories'] })
  tell(c, [c.who, ...(await c.all<{ by_id: string }>(sql`SELECT by_id FROM ties WHERE kind = 'follow' AND to_id = ${c.who} ORDER BY at DESC LIMIT 199`)).map((r) => r.by_id)], { names: ['stories'] })
}
const saw = (c: Ctx, id: string, vote: 0 | 1 | null): Sql[] => [
  // By one, the first time somebody else looks: not from all who did.
  sql`UPDATE stories AS s SET views = s.views + 1 WHERE s.id = ${id} AND ${seen(c)} AND s.by_id <> ${c.who} AND NOT EXISTS (SELECT 1 FROM story_seen WHERE story_id = s.id AND user_id = ${c.who})`,
  sql`INSERT INTO story_seen (story_id, user_id, at, vote) SELECT s.id, ${c.who}, ${c.now}, ${vote} FROM stories s WHERE s.id = ${id} AND ${seen(c)} AND (${vote !== null} OR s.by_id <> ${c.who}) ON CONFLICT (story_id, user_id) DO UPDATE SET vote = COALESCE(vote, excluded.vote)`,
]

/** The stories that are on, the oldest first. Room is for so many drivers: of those they follow before others. */
async function running(c: Ctx): Promise<Row[]> {
  // Of those they follow by who they are, each one's last; of the others the newest, a stretch at a time and only while there is room. None is on for longer than a day: what a driver keeps in highlights is not read.
  // Whom the reader blocked, or muted, is read once, not at each story.
  const day = sql`s.at > ${c.now - STORY_MS} AND s.until > ${c.now}`, shown = sql`(s.hidden_at IS NULL OR s.by_id = ${c.who})`, quiet = sql`(SELECT to_id FROM ties WHERE kind = 'mute' AND by_id = ${c.who} UNION ALL SELECT * FROM ${cut(c)})`
  const [own, theirs] = c.me ? await Promise.all([c.all<{ by_id: string }>(sql`SELECT s.by_id FROM stories s WHERE s.by_id = ${c.who} AND ${day} LIMIT 1`),
    c.all<{ by_id: string; at: number | null }>(sql`SELECT f.to_id AS by_id, (SELECT s.at FROM stories s WHERE s.by_id = f.to_id AND ${day} AND ${shown} ORDER BY s.at DESC LIMIT 1) AS at FROM ties f WHERE f.kind = 'follow' AND f.by_id = ${c.who} AND f.to_id NOT IN ${quiet} ORDER BY at DESC, f.to_id LIMIT ${RINGS}`)]) : [[], []]
  const who = [...own, ...theirs.filter((f) => f.at !== null)].slice(0, RINGS)
  for (let last: { at: number; id: string } | undefined, had = new Set(who.map((w) => w.by_id)); who.length < RINGS;) {
    const next = await c.all<{ id: string; by_id: string; at: number; y: number }>(sql`SELECT s.id, s.by_id, s.at, s.until > ${c.now} AND ${shown} AND s.by_id NOT IN ${quiet} AS y FROM stories s INDEXED BY stories_new WHERE s.at > ${c.now - STORY_MS} ${last ? sql`AND s.at <= ${last.at} AND (s.at < ${last.at} OR s.id < ${last.id})` : sql``} ORDER BY s.at DESC, s.id DESC LIMIT ${SHOWN}`)
    for (const s of next) if (s.y && who.length < RINGS && !had.has(s.by_id)) { had.add(s.by_id); who.push(s) }
    if (next.length < SHOWN) break
    last = next.at(-1)
  }
  return (await c.all<Row>(sql`SELECT * FROM stories s WHERE s.by_id IN ${list(who.map((w) => w.by_id))} AND ${day} AND ${shown} ORDER BY s.at DESC LIMIT ${SHOWN}`)).reverse()
}
/** By driver: the reader's own first, then those with something unseen, then the last posted. */
function ringed<S extends Pick<Story, 'author' | 'at' | 'seen'>>(c: Ctx, all: readonly S[]): { author: Story['author']; stories: S[]; unseen: number }[] {
  const by = new Map<string, S[]>()
  for (const s of all) by.set(s.author.id, [...(by.get(s.author.id) ?? []), s])
  return [...by.values()].map((all) => ({ author: all[0]!.author, stories: all, unseen: all.filter((s) => !s.seen).length }))
    .sort((a, b) => +(b.author.id === c.who) - +(a.author.id === c.who) || +!!b.unseen - +!!a.unseen || b.stories.at(-1)!.at - a.stories.at(-1)!.at)
}

export const stories = {
  /** The reader's own first, then those with something unseen, then the last posted; in a ring the oldest is first. There is room for so many: of those they follow before others. */
  rings: async (c): Promise<Ring[]> => ringsOf(c, await heads(c, await running(c))),
  stories: async (c): Promise<StoryRing[]> => { const rows = await running(c); return ringed(c, await dressed(c, rows)) },
  /** To be looked at from this driver's on (SRV-81): of all it is told that they are there, and those about the first to be seen are sent. The rest is asked for by `some` as it comes near. */
  row: async (c, of: unknown): Promise<Seats> => {
    if (typeof of !== 'string' || of.length > 200) throw no('That could not be read.')
    const rows = await running(c), rings = ringed(c, await heads(c, rows)), at = rings.findIndex((r) => r.author.handle === of), ids = new Set(at < 0 ? [] : near(rings, at, first(rings[at]!)))
    return { rings: rings.map((r) => ({ ...r, stories: r.stories.map(({ id, at, until, seen, mine }) => ({ id, at, until, ...(seen ? { seen } : {}), ...(mine ? { mine } : {}) })) })), there: await dressed(c, rows.filter((r) => ids.has(r.id))) }
  },
  /** By their addresses, those the reader may still see. */
  some: async (c, ids: unknown): Promise<Story[]> => {
    if (!Array.isArray(ids) || ids.length > SOME || ids.some((x) => typeof x !== 'string' || x.length > 200)) throw no('That could not be read.')
    return dressed(c, await c.all<Row>(sql`SELECT * FROM stories s WHERE s.id IN ${list(new Set(ids as string[]))} AND ${seen(c)}`))
  },
  story: async (c, id: unknown) => story(c, id),
  addStory: async (c, draft: unknown): Promise<Story> => {
    const me = need(c), d = obj(draft, 'key', 'attach', 'words', 'poll'), poll = d.poll === undefined ? null : obj(d.poll, 'ask', 'a', 'b'), id = newId('st', c, keyIn(d.key))
    if (!poll && d.attach === undefined) throw no('A story shows a lap or a comparison.')
    const words = text(d.words, 140), body: Body = poll ? { poll: { ask: text(poll.ask, 80, 'Ask something.'), a: attachIn(poll.a), b: attachIn(poll.b) } } : { attach: attachIn(d.attach), ...(words ? { words } : {}) }
    const refs = body.poll ? [body.poll.a, body.poll.b] : [body.attach!]
    // Two sides are two laps, and a story inside a story would have no end.
    if (refs.some((r) => r.kind === 'story' || (body.poll && r.kind !== 'lap'))) throw no('A story shows a lap or a comparison.')
    if (!(await c.one(sql`SELECT 1 FROM stories WHERE id = ${id}`))) {
      if ((await attached(c, refs)).some((x) => x.gone)) throw lost('That lap')
      await limit(c, 'story', A_DAY, 864e5)
      await c.run(sql`INSERT INTO stories (id, by_id, at, until, body) VALUES (${id}, ${me.id}, ${c.now}, ${c.now + STORY_MS}, ${JSON.stringify(body)}) ON CONFLICT (id) DO NOTHING`)
      await announce(c, body)
    }
    return story(c, id)
  },
  removeStory: async (c, id: unknown): Promise<void> => {
    need(c)
    const s = await c.one<{ id: string; by_id: string; body: string }>(sql`SELECT id, by_id, body FROM stories s WHERE id = ${idIn(id)} AND ${seen(c)}`)
    if (!s) return
    // Of a lap they may not see any more there is no story to them either (SRV-98).
    if (s.by_id !== c.who) { if ((await stories.some(c, [s.id]) as Story[]).length) throw mayNot("That isn't yours to delete."); return }
    await c.batch([sql`DELETE FROM stories WHERE id = ${s.id} AND by_id = ${c.who}`, sql`DELETE FROM reactions WHERE of_id = ${`story:${s.id}`}`])
    await announce(c, JSON.parse(s.body) as Body)
  },
  seenStory: async (c, id: unknown): Promise<void> => {
    if (!c.me) return
    const [, n] = await c.batch(saw(c, idIn(id), null))
    if (n) tell(c, [c.who], { names: ['~story-seen'] })
  },
  reactToStory: async (c, id: unknown, what: unknown): Promise<Reacted> => {
    need(c)
    const w = reaction(what), s = await story(c, id), of = `story:${s.id}`
    await limit(c, 'react', 120, 6e4)
    await c.batch([react(c, of, w, sql`EXISTS (SELECT 1 FROM stories s WHERE s.id = ${s.id} AND ${seen(c)})`)])
    tell(c, [c.who, s.author.id], { names: ['reactions'] })
    return (await reactedTo(c, [of])).get(of) ?? { counts: {} }
  },
  /** Once: the first stands. The answer shows how everyone voted. */
  vote: async (c, id: unknown, side: unknown): Promise<Story> => {
    need(c)
    const v = oneOf(side, [0, 1] as const), s = await story(c, id)
    if (s.body.kind !== 'poll') throw no('There is nothing to vote on.')
    await c.batch(saw(c, s.id, v))
    tell(c, [c.who, s.author.id], { names: ['votes'] })
    return story(c, s.id)
  },
  highlights: async (c, handle: unknown): Promise<Highlight[]> => { const u = await personAt(c, idIn(handle)); return u ? shelves(c, u.id) : [] },
  putHighlight: async (c, draft: unknown): Promise<Highlight> => {
    const me = need(c), form = obj(draft, 'key', 'id', 'title', 'storyIds', 'was'), was = form.was === undefined ? null : obj(form.was, 'title', 'storyIds'), is = was && form.id !== undefined ? await c.one<{ title: string; stories: string }>(sql`SELECT title, stories FROM highlights WHERE id = ${idIn(form.id)} AND by_id = ${me.id}`) : null
    if (is && (!Array.isArray(form.storyIds) || !Array.isArray(was!.storyIds))) throw no('That could not be read.')
    // One put in on each of two devices: both are in it.
    const d = is ? { ...form, title: is.title, ...meanwhile({ title: form.title, was: { title: was!.title } }, { title: is.title }, { title: 'the name' }), storyIds: joined(was!.storyIds as unknown[], form.storyIds as unknown[], JSON.parse(is.stories) as unknown[]) } : form
    const key = keyIn(d.key), title = text(d.title, 30, 'Give it a name.'), had = d.id === undefined ? null : idIn(d.id), id = had ?? newId('hl', c, key), there = () => c.one(sql`SELECT 1 FROM highlights WHERE id = ${id} AND by_id = ${me.id}`)
    if (!Array.isArray(d.storyIds) || d.storyIds.length > KEPT) throw no(`A highlight holds ${KEPT} stories at most.`)
    const asked = [...new Set(d.storyIds.map(idIn))], mine = new Set((await c.all<{ id: string }>(sql`SELECT id FROM stories WHERE by_id = ${me.id} AND id IN ${list(asked)}`)).map((s) => s.id)), kept = JSON.stringify(asked.filter((s) => mine.has(s)))
    if (had) {
      if (!(await c.run(sql`UPDATE highlights SET title = ${title}, stories = ${kept} WHERE id = ${id} AND by_id = ${me.id} ${is ? sql`AND (title, stories) IS (${is.title}, ${is.stories})` : sql``}`))) { if (is && await there()) return stories.putHighlight(c, draft); throw lost('That highlight') }
    } else if (!(key && await there()) && !(await c.run(sql`INSERT INTO highlights (id, by_id, title, stories, at) SELECT ${id}, ${me.id}, ${title}, ${kept}, ${c.now} WHERE (SELECT COUNT(*) FROM highlights WHERE by_id = ${me.id}) < ${SHELVES} ON CONFLICT (id) DO NOTHING`)) && !(await there())) throw no(`You have ${SHELVES} highlights. Remove one first.`)
    tell(c, [me.id], { names: ['highlights'] })
    return (await shelves(c, me.id)).find((h) => h.id === id)!
  },
  removeHighlight: async (c, id: unknown): Promise<void> => { need(c); await c.run(sql`DELETE FROM highlights WHERE id = ${idIn(id)} AND by_id = ${c.who}`); tell(c, [c.who], { names: ['highlights'] }) },
} satisfies Table

/** How far back a clean-up looks for stories that are over, but for one a day. */
const LATELY = 2 * 864e5
/** Over for an hour, and in no highlight: whoever is looking at one that ends may still keep it. Those kept in a highlight stay for good, and each time all of them were looked at again, more with every month (223,000 rows after
 *  a year with 20,000 drivers, SRV-99): so it is what ended lately, and once a day all, for what was taken out of a highlight long after. */
export async function over(c: Ctx): Promise<void> {
  const last = (await readOf<number>(c, 'stories'))?.at ?? 0, all = last < c.now - 864e5 || last > c.now
  const dead = (await c.all<{ id: string }>(sql`SELECT id FROM stories s WHERE s.until < ${c.now - 36e5} ${all ? sql`` : sql`AND s.until > ${c.now - LATELY}`} AND NOT ${held} LIMIT 500`)).map((s) => s.id)
  if (dead.length) await c.batch([sql`DELETE FROM stories AS s WHERE s.id IN ${list(dead)} AND NOT ${held}`, sql`DELETE FROM reactions WHERE of_id IN ${list(dead.map((id) => `story:${id}`))} AND NOT EXISTS (SELECT 1 FROM stories WHERE 'story:' || id = of_id)`])
  // While there are more than one time takes, the next goes on with all.
  if (all && dead.length < 500) await c.run(wrote('stories', dead.length, c.now))
}
