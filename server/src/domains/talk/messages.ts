// Messages (community.md §4.4). Who is in a thread is `thread_people`: `request` while somebody they did not let in waits for their yes, `left_at` while it is
// not in their list (it is back when somebody writes there; for whoever was only written to, from the beginning). A group is left for good (`GONE`). In a thread no two messages have one
// `at`, so it is their order, the cursor and how far one has read. Whoever was added to a group reads it from then on (`from_at`). What is said is in no log, no Activity and nothing that is told.
import { readTalk, SOUND_MAX, type Talk } from '../../../../web/src/talk/clock'
import { SocialError, type Page, type User } from '../../../../web/src/social/contracts'
import { GROUP_MAX, GROUP_NAME_MAX, MESSAGE_MAX, type Attach, type Message, type Reacted, type Thread } from '../../../../web/src/community/types'
import { Ctx, cursorIn, cursorOf, lost, need, newId, no, sent } from '../../ctx'
import { peopleOf } from '../../dress'
import { limit } from '../../limit'
import { giving } from '../../media'
import { tell } from '../../live'
import { inSight, unmuted } from '../../see'
import { voiceOf } from '../../sound'
import { and, list, sql, type Sql } from '../../sql'
import { spokenIn } from '../study/spoken'
import type { Table } from '../table'
import { attached, attachedOne } from './attach'
import { attachIn, idIn, keyIn, number, obj, on, reaction, text } from './given'
import { react, reactedTo } from './reacted'

const THREAD = 'That conversation', UNDO_MS = 3e5
/** `left_at` of whoever has left a group: later than anything that will be said there. The row stays, so that who is left last still has what was said. */
const GONE = 9e15
/** In it, or back in it with the next message. `p`: a row of thread_people. */
export const stays = sql`(p.left_at IS NULL OR p.left_at < ${GONE})`
/** Somebody the reader hears at all: neither has blocked the other, and they are still here. `who`: a column with an id. */
const heard = inSight
/** There is somebody in thread `t` besides the reader whom they hear: a block closes a thread of two for both. */
const alive = (c: Ctx, t: Sql): Sql => sql`EXISTS (SELECT 1 FROM thread_people o WHERE o.thread_id = ${t} AND o.user_id <> ${c.who} AND ${heard(c, sql`o.user_id`)})`
/** Whether `u` (a row of users) has not let the reader in. */
const asks = (c: Ctx): Sql => sql`(u.messages_for <> 'everyone' AND NOT EXISTS (SELECT 1 FROM ties WHERE kind = 'follow' AND by_id = u.id AND to_id = ${c.who}))`

/** Whether `u` takes nothing from the reader, not even as a request: from nobody new, or from nobody they do not follow ('only', SRV-102.10). */
const shuts = (c: Ctx): Sql => sql`(u.messages_for = 'nobody' OR (u.messages_for = 'only' AND ${asks(c)}))`
const refuses = (u: { name: string; messages_for: string }): SocialError => new SocialError('forbidden', u.messages_for === 'only' ? `${u.name} takes messages only from people they follow.` : `${u.name} doesn't take messages.`)

interface Row { id: string; name: string | null; pair: string | null; made_at: number; seen_at: number; muted: number; request: number; from_at: number; spoke: number | null }
interface Said { id: string; thread_id: string; by_id: string; at: number; text: string; attach: string | null; talk: string | null; reply_to: string | null; gone_at: number | null; hidden_at: number | null }
/** Taken back, or out of sight by staff: that one its author still sees. */
const away = (c: Ctx, m: Said): boolean => m.gone_at !== null || (m.hidden_at !== null && m.by_id !== c.who)
const here = (c: Ctx): Sql => sql`m.gone_at IS NULL AND (m.hidden_at IS NULL OR m.by_id = ${c.who})`

const rows = (c: Ctx, where: Sql, many: number, before?: (string | number)[] | null): Promise<Row[]> => c.all<Row>(sql`SELECT * FROM (SELECT t.id, t.name, t.pair, t.made_at, p.seen_at, p.muted, p.left_at, p.request, p.from_at,
    (SELECT m.at FROM messages m WHERE m.thread_id = t.id AND m.at > p.from_at AND ${heard(c, sql`m.by_id`)} ORDER BY m.at DESC LIMIT 1) AS spoke FROM thread_people p JOIN threads t ON t.id = p.thread_id WHERE p.user_id = ${c.who} AND ${where} AND ${alive(c, sql`t.id`)})
  WHERE ${and(sql`left_at IS NULL OR spoke > left_at`, before && sql`(COALESCE(spoke, made_at), id) < (${before[0]}, ${before[1]})`)} ORDER BY COALESCE(spoke, made_at) DESC, id DESC LIMIT ${many}`)
/** Whether thread `t` is in the list of the reader, whose row of it is `p`, as `rows` has it: for the account's own copy (account/leave.ts). */
export const listed = (c: Ctx): Sql => sql`(${alive(c, sql`t.id`)} AND (p.left_at IS NULL OR EXISTS (SELECT 1 FROM messages m WHERE m.thread_id = t.id AND m.at > MAX(p.left_at, p.from_at) AND ${heard(c, sql`m.by_id`)})))`
async function row(c: Ctx, id: unknown): Promise<Row> { const t = (await rows(c, sql`t.id = ${idIn(id)}`, 1))[0]; if (!t) throw lost(THREAD); return t }
const two = (t: Row): boolean => t.pair?.split('|').length === 2

async function dressed(c: Ctx, all: readonly Said[], request: (thread: string) => boolean): Promise<Message[]> {
  const whole = all.filter((m) => !away(c, m) && m.attach), [people, reacted, att] = await Promise.all([peopleOf(c, all.map((m) => m.by_id)), reactedTo(c, all.map((m) => `message:${m.id}`)), attached(c, whole.map((m) => JSON.parse(m.attach!) as Attach))]), by = new Map(whole.map((m, i) => [m.id, att[i]!]))
  // What was said before the reader was added is not named either: an answer to it is a message as any.
  const to = all.flatMap((m) => m.reply_to ?? []), theirs = new Set(to.length ? (await c.all<{ id: string }>(sql`SELECT m.id FROM messages m JOIN thread_people p ON p.thread_id = m.thread_id AND p.user_id = ${c.who} WHERE m.id IN ${list(to)} AND m.at > p.from_at`)).map((m) => m.id) : [])
  return all.flatMap((m): Message[] => {
    const from = people.get(m.by_id), a = by.get(m.id), does = reacted.get(`message:${m.id}`)
    if (!from) return []
    if (away(c, m)) return [{ id: m.id, threadId: m.thread_id, from, at: m.at, text: '', deleted: true, ...(m.by_id === c.who ? { mine: true } : {}) }]
    // A stranger's voice is not played to anybody who has not let them in.
    return [{ id: m.id, threadId: m.thread_id, from, at: m.at, text: m.text, ...(a ? { attach: a } : {}), ...(m.talk && !request(m.thread_id) ? { talk: JSON.parse(m.talk) as Talk } : {}), ...(m.reply_to && theirs.has(m.reply_to) ? { replyTo: m.reply_to } : {}), ...(does ? { reacted: does } : {}), ...(m.by_id === c.who ? { mine: true } : {}) }]
  })
}
async function threadsOf(c: Ctx, all: readonly Row[]): Promise<Thread[]> {
  if (!all.length) return []
  const ids = all.map((t) => t.id), asked = new Set(all.flatMap((t) => (t.request ? t.id : [])))
  const [who, said, unread] = await Promise.all([
    c.all<{ thread_id: string; user_id: string }>(sql`SELECT thread_id, user_id FROM thread_people p WHERE thread_id IN ${list(ids)} AND user_id <> ${c.who} AND ${stays}`),
    c.all<Said>(sql`SELECT m.* FROM json_each(${JSON.stringify(all.flatMap((t) => (t.spoke === null ? [] : [[t.id, t.spoke]])))}) j JOIN messages m ON m.thread_id = json_extract(j.value, '$[0]') AND m.at = json_extract(j.value, '$[1]')`),
    c.all<{ thread_id: string; n: number }>(sql`SELECT m.thread_id, COUNT(*) AS n FROM thread_people p JOIN messages m ON m.thread_id = p.thread_id AND m.at > p.seen_at WHERE p.user_id = ${c.who} AND p.thread_id IN ${list(ids)} AND m.by_id <> ${c.who} AND ${here(c)} AND ${heard(c, sql`m.by_id`)} GROUP BY m.thread_id`),
  ])
  const [people, last] = await Promise.all([peopleOf(c, who.map((w) => w.user_id)), dressed(c, said, (t) => asked.has(t))])
  return all.map((t): Thread => ({ id: t.id, people: who.flatMap((w): User[] => { const u = w.thread_id === t.id && people.get(w.user_id); return u ? [u] : [] }), ...(two(t) ? {} : { group: true as const }), ...(t.name ? { name: t.name } : {}), last: last.find((m) => m.threadId === t.id) ?? null, unread: unread.find((u) => u.thread_id === t.id)?.n ?? 0,
    ...(t.request ? { request: true as const } : {}), ...(t.muted ? { muted: true } : {}) }))
}
const thread = async (c: Ctx, id: unknown): Promise<Thread> => (await threadsOf(c, [await row(c, id)]))[0]!
/** Everybody in it who may hear of what the reader does there, themselves too: their other pages. */
async function others(c: Ctx, id: string, asked = true): Promise<string[]> {
  return (await c.all<{ user_id: string }>(sql`SELECT user_id FROM thread_people p WHERE thread_id = ${id} AND user_id <> ${c.who} AND ${heard(c, sql`p.user_id`)} AND ${stays}${asked ? sql`` : sql` AND request = 0 AND (left_at IS NULL OR left_at < (SELECT last_at FROM threads WHERE id = p.thread_id))`}`)).map((p) => p.user_id)
}
const told = async (c: Ctx, id: string, ...names: string[]): Promise<void> => tell(c, [c.who, ...(await others(c, id))], { names: ['messages', 'threads', ...names] })
/** One the reader may hear, with its thread. */
async function said(c: Ctx, id: unknown): Promise<{ m: Said; t: Row }> {
  const m = await c.one<Said>(sql`SELECT * FROM messages m WHERE id = ${idIn(id)} AND ${here(c)} AND ${heard(c, sql`m.by_id`)}`)
  // One said where the reader is not is no message either: by another line it would be told that there is one (SRV-91).
  const t = m && (await rows(c, sql`t.id = ${m.thread_id}`, 1))[0]
  if (!m || !t || m.at <= t.from_at) throw lost('That message')
  return { m, t }
}
/** For people/reports.ts: one message as somebody in the conversation has it before them. */
export const messageAt = async (c: Ctx, id: string): Promise<{ id: string; by: string; text: string; spoken: string[]; with: Attach['kind'] | null }> => { const { m, t } = await said(c, id), [voice = '', words = ''] = spokenIn(m.talk); return { id: m.id, by: m.by_id, text: m.text, /* Of a request what was said in it is not told, by a report neither. */ spoken: t.request ? [voice] : [voice, words], with: m.attach ? (JSON.parse(m.attach) as Attach).kind : null } }
/** For domains/sounds.ts: the voice of a message. */
export const hears = (c: Ctx, id: string): Promise<boolean> => said(c, id).then(({ t }) => !t.request, () => false)
/** For study/laid.ts: whose message it is, and the two laps it brings. */
export async function pairIn(c: Ctx, id: string): Promise<{ by: string[]; on: string; lap: string } | null> {
  const is = await said(c, id).catch(() => null), a = is?.m.attach ? JSON.parse(is.m.attach) as Attach : null
  return a?.kind === 'compare' ? { by: [is!.m.by_id], on: a.b, lap: a.a } : null
}
/** The reader is in it, asked in the statement itself. */
const amongst = (c: Ctx, t: Sql = sql`threads.id`): Sql => sql`EXISTS (SELECT 1 FROM thread_people p WHERE p.thread_id = ${t} AND p.user_id = ${c.who} AND p.request = 0 AND ${stays})`
/** One the reader is in, and said yes to, that is no conversation of two. */
async function group(c: Ctx, id: unknown): Promise<Row> {
  need(c)
  const t = await row(c, id)
  if (t.request) throw no('Accept the conversation first.')
  if (two(t)) throw no('Only a group has a name and takes more drivers. Begin one.')
  return t
}
async function mark(c: Ctx, id: unknown, set: Sql): Promise<void> {
  need(c)
  if (!(await c.run(sql`UPDATE thread_people SET ${set} WHERE thread_id = ${idIn(id)} AND user_id = ${c.who}`))) throw lost(THREAD)
  tell(c, [c.who], { names: ['threads', 'thread-marks'] })
}
/** A conversation of two is back with the next message. Out of a group one is for good; it is found by its people no more, so that whoever asks for all of them again begins a new one. */
async function leave(c: Ctx, id: unknown): Promise<void> {
  need(c)
  const [out, group] = await c.batch([
    sql`UPDATE thread_people SET left_at = (SELECT CASE WHEN pair IS NOT NULL AND LENGTH(pair) - LENGTH(REPLACE(pair, '|', '')) = 1 THEN MAX(last_at, made_at + 1, ${c.now}) ELSE ${GONE} END FROM threads WHERE id = thread_id) WHERE thread_id = ${idIn(id)} AND user_id = ${c.who}`,
    sql`UPDATE threads SET pair = NULL WHERE id = ${idIn(id)} AND EXISTS (SELECT 1 FROM thread_people WHERE thread_id = threads.id AND user_id = ${c.who} AND left_at = ${GONE})`,
  ])
  if (!out) throw lost(THREAD)
  // Of a conversation of two the other hears nothing.
  tell(c, [c.who, ...(group ? await others(c, idIn(id)) : [])], { names: ['threads', 'thread-marks'] })
}

export const messages = {
  threads: async (c, cursor?: string | null): Promise<Page<Thread>> => {
    if (!c.me) return { items: [], next: null }
    const all = await rows(c, sql`1`, 21, cursorIn(cursor, 2)), page = all.slice(0, 20), end = page.at(-1)
    return { items: await threadsOf(c, page), next: all.length > 20 && end ? cursorOf(end.spoke ?? end.made_at, end.id) : null }
  },
  thread: async (c, id: unknown) => { need(c); return thread(c, id) },
  /** Newest first. */
  messages: async (c, id: unknown, cursor?: string | null): Promise<Page<Message>> => {
    need(c)
    const t = await row(c, id), at = cursorIn(cursor, 1)
    const all = await c.all<Said>(sql`SELECT * FROM messages m WHERE thread_id = ${t.id} AND m.at > ${t.from_at} AND ${and(heard(c, sql`m.by_id`), at && sql`at < ${at[0]}`)} ORDER BY at DESC LIMIT 31`), page = all.slice(0, 30)
    return { items: await dressed(c, page, () => !!t.request), next: all.length > 30 ? cursorOf(page.at(-1)!.at) : null }
  },
  /** One thread for the same people whoever begins it, also when two do at once: `pair` holds them all, sorted. */
  startThread: async (c, handles: unknown): Promise<Thread> => {
    const me = need(c)
    if (!Array.isArray(handles) || !handles.length || handles.length > 50 || !handles.every((h) => typeof h === 'string' && h.length <= 40)) throw no(`Write to one driver, or to ${GROUP_MAX - 1} at most.`)
    const named = [...new Set((handles as string[]).map((h) => h.toLowerCase()))].filter((h) => h !== me.user.handle)
    if (!named.length || named.length > GROUP_MAX - 1) throw no(`Write to one driver, or to ${GROUP_MAX - 1} at most.`)
    const people = await c.all<{ id: string; name: string; messages_for: string; shut: number }>(sql`SELECT id, name, messages_for, ${shuts(c)} AS shut FROM users u WHERE handle IN ${list(named)} AND ${heard(c, sql`u.id`)}`)
    if (people.length < named.length) throw lost('That driver')
    const ids = [me.id, ...people.map((p) => p.id)].sort(), pair = ids.join('|'), had = await c.one<{ id: string }>(sql`SELECT id FROM threads WHERE pair = ${pair}`), shut = people.find((p) => p.shut)
    if (!had && shut) throw refuses(shut)
    if (!had) await limit(c, 'thread', 40, 36e5)
    await c.batch([
      sql`INSERT INTO threads (id, by_id, pair, made_at, last_at) VALUES (${newId('th')}, ${me.id}, ${pair}, ${c.now}, ${c.now}) ON CONFLICT (pair) DO NOTHING`,
      sql`INSERT INTO thread_people (thread_id, user_id, left_at, request) SELECT t.id, u.id, CASE WHEN u.id = ${me.id} THEN NULL ELSE t.made_at END, u.id <> ${me.id} AND ${asks(c)} FROM threads t JOIN users u ON u.id IN ${list(ids)} WHERE t.pair = ${pair} ON CONFLICT DO NOTHING`,
      sql`UPDATE thread_people SET left_at = NULL WHERE user_id = ${me.id} AND thread_id = (SELECT id FROM threads WHERE pair = ${pair})`,
    ])
    tell(c, [me.id], { names: ['threads'] })
    return thread(c, (await c.one<{ id: string }>(sql`SELECT id FROM threads WHERE pair = ${pair}`))!.id)
  },
  /** A group's name, which all in it may give and nobody else sees; none: its people's names again. */
  nameThread: async (c, id: unknown, name: unknown): Promise<Thread> => {
    const t = await group(c, id), words = text(name, GROUP_NAME_MAX).replace(/\s+/g, ' ')
    await limit(c, 'name thread', 20, 36e5)
    await c.run(sql`UPDATE threads SET name = ${words || null} WHERE id = ${t.id} AND ${amongst(c)}`)
    await told(c, t.id)
    return thread(c, t.id)
  },
  /** More drivers into a group, by whoever is in it. They read what is said from now on. Whoever did not let the reader in is asked first, and so is whoever had left it; who said no to it is not asked again. */
  addToThread: async (c, id: unknown, handles: unknown): Promise<Thread> => {
    const t = await group(c, id), many = `A group has ${GROUP_MAX} drivers at most.`
    if (!Array.isArray(handles) || !handles.length || handles.length >= GROUP_MAX || !handles.every((h) => typeof h === 'string' && h.length <= 40)) throw no(many)
    const named = [...new Set((handles as string[]).map((h) => h.toLowerCase()))]
    const people = await c.all<{ id: string; name: string; messages_for: string; shut: number; within: number; refused: number }>(sql`SELECT id, name, messages_for, ${shuts(c)} AS shut, EXISTS (SELECT 1 FROM thread_people p WHERE p.thread_id = ${t.id} AND p.user_id = u.id AND ${stays}) AS within, EXISTS (SELECT 1 FROM thread_people p WHERE p.thread_id = ${t.id} AND p.user_id = u.id AND p.left_at >= ${GONE} AND p.request = 1) AS refused FROM users u WHERE handle IN ${list(named)} AND (id = ${c.who} OR ${heard(c, sql`u.id`)})`)
    if (people.length < named.length) throw lost('That driver')
    const come = people.filter((p) => !p.within), shut = come.find((p) => p.shut), ids = list(come.map((p) => p.id))
    if (shut) throw refuses(shut)
    const out = come.find((p) => p.refused)
    if (out) throw new SocialError('forbidden', `${out.name} left this group.`)
    if (!come.length) return thread(c, t.id)
    await limit(c, 'thread', 40, 36e5)
    const [put] = await c.batch([
      sql`INSERT INTO thread_people (thread_id, user_id, seen_at, left_at, request, from_at) SELECT t.id, u.id, t.last_at, t.last_at, ${asks(c)}, t.last_at FROM threads t JOIN users u ON u.id IN ${ids}
        WHERE t.id = ${t.id} AND ${amongst(c, sql`t.id`)} AND (SELECT COUNT(*) FROM thread_people p WHERE p.thread_id = t.id AND ${stays}) + ${come.length} <= ${GROUP_MAX}
        ON CONFLICT (thread_id, user_id) DO UPDATE SET seen_at = excluded.seen_at, left_at = excluded.left_at, from_at = excluded.from_at, request = 1 WHERE thread_people.left_at >= ${GONE} AND thread_people.request = 0`,
      // It is no longer the conversation of just those it began with: whoever asks for these again begins one.
      sql`UPDATE threads SET pair = NULL WHERE id = ${t.id} AND EXISTS (SELECT 1 FROM thread_people p WHERE p.thread_id = threads.id AND p.user_id IN ${ids} AND ${stays})`,
    ])
    if (!put) throw no(many)
    await told(c, t.id)
    return thread(c, t.id)
  },
  send: async (c, threadId: unknown, draft: unknown): Promise<Message> => {
    const me = need(c), d = obj(draft, 'key', 'text', 'attach', 'talk', 'sound', 'replyTo'), t = await row(c, threadId), key = keyIn(d.key), words = text(d.text, MESSAGE_MAX), ref = d.attach === undefined ? null : attachIn(d.attach), re = d.replyTo === undefined ? null : idIn(d.replyTo)
    if (!words && !ref) throw no('Write something first.')
    // The page shows it under this very id before the answer is there; a key somebody else has used is refused below.
    const id = key ? `ms-${key}` : newId('ms'), mine = () => c.one<Said>(sql`SELECT * FROM messages WHERE id = ${id} AND by_id = ${me.id} AND thread_id = ${t.id}`)
    if (!(key && (await mine()))) {
      await limit(c, 'message', 60, 6e4)
      if (ref && (await attachedOne(c, ref)).gone) throw lost('What you attached')
      const talk = d.talk !== undefined && ref?.kind === 'compare' ? readTalk(d.talk, (p) => p === ref.a || p === ref.b) : null, sound = d.sound === undefined || d.sound === null ? null : sent(d.sound)
      if ((d.talk !== undefined && !talk) || !talk?.sound !== !sound || (sound && (sound.size > SOUND_MAX || !/^(audio|video)\//.test(sound.type))) || (sound && !(await voiceOf(c, sound)))) throw no('That talk can’t be sent. Record it again.')
      const none = sql`NOT EXISTS (SELECT 1 FROM messages WHERE thread_id = ${t.id})`
      const [, put] = await giving(c, `talk:message:${id}`, sound ? [sound.key] : [], [
        // Who may write to them is what they say when the first word comes, not when the thread was opened.
        sql`UPDATE thread_people SET request = (SELECT ${asks(c)} FROM users u WHERE u.id = thread_people.user_id) WHERE thread_id = ${t.id} AND user_id <> ${me.id} AND ${none}`,
        sql`INSERT INTO messages (id, thread_id, by_id, at, text, attach, talk, sound_key, reply_to) SELECT ${id}, t.id, ${me.id}, MAX(${c.now}, t.last_at + 1), ${words}, ${ref && JSON.stringify(ref)}, ${talk && JSON.stringify(talk)}, ${sound?.key ?? null}, (SELECT id FROM messages WHERE id = ${re} AND thread_id = t.id AND at > ${t.from_at})
          FROM threads t WHERE t.id = ${t.id} AND ${alive(c, sql`t.id`)} AND EXISTS (SELECT 1 FROM thread_people p WHERE p.thread_id = t.id AND p.user_id = ${me.id} AND ${stays})
          AND NOT EXISTS (SELECT 1 FROM thread_people p JOIN users u ON u.id = p.user_id WHERE p.thread_id = t.id AND p.user_id <> ${me.id} AND ${stays} AND ${shuts(c)} AND (${none} ${two(t) ? sql`OR p.request = 1` : sql``})) ON CONFLICT (id) DO NOTHING`,
        sql`UPDATE threads SET last_at = MAX(last_at, COALESCE((SELECT MAX(at) FROM messages WHERE thread_id = ${t.id}), 0)) WHERE id = ${t.id}`,
        // To answer is to let them in.
        sql`UPDATE thread_people SET request = 0 WHERE thread_id = ${t.id} AND user_id = ${me.id} AND EXISTS (SELECT 1 FROM messages WHERE id = ${id} AND by_id = ${me.id})`,
        ...(sound ? [sql`UPDATE blobs SET used_by = ${`talk:message:${id}`} WHERE key = ${sound.key} AND used_by IS NULL AND EXISTS (SELECT 1 FROM messages WHERE id = ${id} AND sound_key = ${sound.key})`] : []),
      ])
      if (!put && !(await mine())) { await row(c, t.id); throw new SocialError('forbidden', "They don't take messages.") }
      await told(c, t.id)
    }
    return (await dressed(c, [(await mine())!], () => false))[0]!
  },
  reactToMessage: async (c, id: unknown, what: unknown): Promise<Reacted> => {
    need(c)
    const w = reaction(what), { m, t } = await said(c, id), of = `message:${m.id}`
    // It would tell them that it was read.
    if (t.request) throw no('Accept the conversation first.')
    await limit(c, 'react', 120, 6e4)
    await c.batch([react(c, of, w, sql`EXISTS (SELECT 1 FROM messages WHERE id = ${m.id} AND gone_at IS NULL)`)])
    await told(c, t.id, 'reactions')
    return (await reactedTo(c, [of])).get(of) ?? { counts: {} }
  },
  /** How far one has read is told to nobody but one's own other pages. */
  readThread: async (c, id: unknown, at: unknown): Promise<void> => {
    const to = number(at, 0, 1e15)
    await mark(c, id, sql`seen_at = MAX(seen_at, MIN(${to}, (SELECT last_at FROM threads WHERE id = thread_id)))`)
  },
  muteThread: async (c, id: unknown, yes?: unknown): Promise<void> => mark(c, id, sql`muted = ${on(yes, true)}`),
  leaveThread: async (c, id: unknown): Promise<void> => leave(c, id),
  answerRequest: async (c, id: unknown, accept: unknown): Promise<void> => (on(accept) ? mark(c, id, sql`request = 0`) : leave(c, id)),
  /** Those with something unread; muted ones and requests aside. */
  unreadThreads: async (c): Promise<number> => (c.me ? (await c.one<{ n: number }>(sql`SELECT COUNT(*) AS n FROM thread_people p WHERE user_id = ${c.who} AND muted = 0 AND request = 0 AND ${alive(c, sql`p.thread_id`)}
    AND EXISTS (SELECT 1 FROM messages m WHERE m.thread_id = p.thread_id AND m.at > MAX(p.seen_at, COALESCE(p.left_at, 0)) AND m.by_id <> ${c.who} AND ${here(c)} AND ${heard(c, sql`m.by_id`)})`))!.n : 0),
  /** Nobody is known to write before they do: open pages are told (`typing`). */
  writing: async (): Promise<null> => null,
  /** The reader is writing there. More than one in three seconds is not passed on. Nothing is said of it where either has yet to say yes. */
  typing: async (c, id: unknown): Promise<void> => {
    need(c)
    const t = await row(c, id)
    if (t.request || (await limit(c, `typing ${t.id}`, 1, 3000).then(() => false, () => true))) return
    tell(c, await others(c, t.id, false), { writing: { thread: t.id, who: c.who } })
  },
} satisfies Table

/** Whether somebody has asked since the reader last had their requests before them: yes or no, never how many. A request asks once, with its first word; more words, or a new try after a no, do not ask again. */
const fresh = async (c: Ctx): Promise<boolean> => !!c.me && !!(await c.one(sql`SELECT 1 FROM thread_people p WHERE user_id = ${c.who} AND request = 1 AND muted = 0 AND ${alive(c, sql`p.thread_id`)}
    AND (SELECT CASE WHEN SUM(m.gone_at IS NULL AND m.hidden_at IS NULL) > 0 THEN MIN(m.at) END FROM messages m WHERE m.thread_id = p.thread_id AND m.at > p.from_at AND ${heard(c, sql`m.by_id`)} AND ${unmuted(c, sql`m.by_id`)})
      > MAX(p.seen_at, COALESCE(p.left_at, 0), (SELECT asks_seen_at FROM users WHERE id = ${c.who})) LIMIT 1`))
export const requests = {
  fresh,
  /** Their list was open. Told to nobody but the reader's own other pages. */
  looked: async (c): Promise<void> => {
    need(c)
    if (!(await fresh(c))) return
    await c.run(sql`UPDATE users SET asks_seen_at = MAX(${c.now}, (SELECT COALESCE(MAX(t.last_at), 0) FROM thread_people p JOIN threads t ON t.id = p.thread_id WHERE p.user_id = ${c.who} AND p.request = 1)) WHERE id = ${c.who}`)
    tell(c, [c.who], { names: ['threads'] })
  },
} satisfies Table

export const undo = {
  /** That something was said stays; the words go, and for good a few minutes later (`scrub`). */
  unsend: async (c, id: unknown): Promise<void> => {
    need(c)
    const t = await c.one<{ thread_id: string }>(sql`UPDATE messages SET gone_at = ${c.now} WHERE id = ${idIn(id)} AND by_id = ${c.who} AND gone_at IS NULL RETURNING thread_id`)
    if (t) await told(c, t.thread_id)
  },
  resend: async (c, id: unknown): Promise<void> => {
    need(c)
    const t = await c.one<{ thread_id: string }>(sql`UPDATE messages SET gone_at = NULL WHERE id = ${idIn(id)} AND by_id = ${c.who} AND gone_at > ${c.now - UNDO_MS} AND (text <> '' OR attach IS NOT NULL) RETURNING thread_id`)
    // Asked again, for the answer was lost: it is back already.
    if (!t && await c.one(sql`SELECT 1 FROM messages WHERE id = ${idIn(id)} AND by_id = ${c.who} AND gone_at IS NULL`)) return
    if (!t) throw lost('That message')
    await told(c, t.thread_id)
  },
} satisfies Table

/** What was taken back and can be brought back no more. Whether that still holds is asked in each statement: one brought back in its last second was on the list already, and lost its words. */
export async function scrub(c: Ctx): Promise<void> {
  const over = sql`gone_at < ${c.now - UNDO_MS}`
  const dead = await c.all<{ id: string }>(sql`SELECT id FROM messages WHERE gone_at IS NOT NULL AND (text <> '' OR attach IS NOT NULL) AND ${over} LIMIT 200`)
  const ids = list(dead.map((m) => m.id))
  if (dead.length) await c.batch([
    // First, while the message still says which is its voice.
    sql`UPDATE blobs SET used_by = NULL, at = 0 WHERE key IN (SELECT sound_key FROM messages WHERE id IN ${ids} AND ${over})`,
    sql`UPDATE messages SET text = '', attach = NULL, talk = NULL, sound_key = NULL WHERE id IN ${ids} AND ${over}`,
    sql`DELETE FROM reactions WHERE of_id IN (SELECT 'message:' || id FROM messages WHERE id IN ${ids} AND ${over})`,
  ])
}
