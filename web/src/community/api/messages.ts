// 4 Messages (community.md §4.4). Collections: `threads`, `messages`, `thread-marks`, `reactions`. Nothing is sent anywhere: the sample drivers
// answer by themselves (scenes/messages.scene.ts), and the page says so once.
import { SocialError, type User } from '../../social/contracts'
import { readTalk, type Talk } from '../../talk/clock'
import { dropSounds, putSound, soundOf } from '../../talk/keep'
import { and, byFile } from '../../friends/names'
import { resolve } from '../attach'
import { factsOf } from '../facts'
import { dressed, paged } from '../paged'
import { lapsOf, lost, mayReach, reader, signedIn, visible, type Reader } from '../reader'
import { react, reactedTo } from '../reacted'
import { HOUR, play, worldOf } from '../scenes'
import { messagesScene, threadsScene, type SampleMessage, type Wrote } from '../scenes/messages.scene'
import { collection, newId } from '../store'
import { no, words } from '../text'
import { GROUP_MAX, GROUP_NAME_MAX, MESSAGE_MAX, type Attach, type Message, type MessageDraft, type Page, type Reacted, type Reaction, type Thread } from '../types'

interface KeptThread { id: string; by: string; people: string[]; name?: string; at: number }
interface KeptMessage { id: string; by: string; thread: string; at: number; text: string; attach?: Attach; talk?: Talk; replyTo?: string; deleted?: true }
/** What the reader made of a thread; id `<reader>|<thread>`. */
interface KeptMark { id: string; by: string; thread: string; seen?: number; muted?: true; left?: number; accepted?: true }
const keptThreads = collection<KeptThread>('threads'), kept = collection<KeptMessage>('messages'), marks = collection<KeptMark>('thread-marks')
/** For useLive. */
export const MESSAGES = ['threads', 'messages', 'thread-marks', 'reactions']

interface Row { id: string; at: number; people: string[]; group?: true; name?: string; request?: true; mark?: KeptMark; said: Said[]; /** Read up to here. */ seen: number }
type Said = Omit<KeptMessage, 'text'> & { text?: string; more?: SampleMessage }
/** Everything the reader is in, the last spoken in first. */
async function rows(r: Reader): Promise<Row[]> {
  if (!r.me) return []
  const [own, all, mine, sample] = await Promise.all([keptThreads.list(), kept.list(), marks.list(), play(r, threadsScene, undefined, 'page')]), mark = new Map(mine.filter((m) => m.by === r.id).map((m) => [m.thread, m]))
  const open = [...sample.filter((m) => !m.it.request || !/^(nobody|only)$/.test(r.privacy.messages ?? '')).map((m) => ({ id: m.id, at: m.at, ...m.it, ...(m.it.request && r.privacy.messages === 'everyone' ? { request: undefined } : {}) })),
    ...own.filter((t) => t.by === r.id || t.people.includes(r.id)).map((t) => ({ ...t, people: [t.by, ...t.people].filter((id) => id !== r.id) }))]
  const { since } = await worldOf(r), people = new Map(open.map((t) => [t.id, t.people]))
  const wrote = all.filter((m) => m.by === r.id && !m.deleted && people.has(m.thread)).sort((a, b) => a.at - b.at).map((m): Wrote => ({ ...m, people: people.get(m.thread)! }))
  const said = new Map<string, Said[]>()
  for (const m of [...all.filter((m) => visible(r, { by: m.by }, 'page')), ...(await play(r, messagesScene, wrote, 'page')).map((m): Said => ({ id: m.id, by: m.by, at: m.at, thread: m.it.thread, text: m.it.text, attach: m.it.attach, more: m.it }))]) { const t = said.get(m.thread); if (t) t.push(m); else said.set(m.thread, [m]) }
  return open.flatMap((t): Row[] => {
    const m = mark.get(t.id), all = (said.get(t.id) ?? []).sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1))
    // Between two a block closes it for both; in a group the one blocked is not heard.
    if (t.people.length === 1 && r.blocked(t.people[0]!)) return []
    if (m?.left && !(all[0] && all[0].at > m.left)) return []
    return [{ id: t.id, people: t.people.filter((id) => !r.blocked(id)), ...(t.people.length > 1 ? { group: true as const } : {}), ...('name' in t && t.name ? { name: t.name } : {}), at: all[0]?.at ?? t.at, ...('request' in t && t.request && !m?.accepted ? { request: true as const } : {}), ...(m ? { mark: m } : {}), said: all, seen: m?.seen ?? since - 12 * HOUR }]
  }).sort((a, b) => b.at - a.at)
}
async function message(r: Reader, m: Said, reacted: (of: string) => Reacted | undefined): Promise<Message> {
  let text = m.text ?? ''
  if (!m.text && m.more?.about) {
    const { about: { a, b }, n } = m.more, laps = await lapsOf([a, b], r)
    text = laps.size === 2 ? await Promise.all([import('../voices'), factsOf(laps.get(a)!, laps.get(b)!)]).then(([v, f]) => v.say(v.voiceOf(m.by), f, n)) : 'One of those laps is gone.'
  }
  const does = reacted(`message:${m.id}`)
  return { id: m.id, threadId: m.thread, from: r.person(m.by)!, at: m.at, text: m.deleted ? '' : text, ...(m.attach && !m.deleted ? { attach: await resolve(m.attach, r) } : {}), ...(m.talk && !m.deleted ? { talk: m.talk } : {}), ...(m.replyTo ? { replyTo: m.replyTo } : {}),
    ...(m.deleted ? { deleted: true as const } : {}), ...(does ? { reacted: does } : {}), ...(m.by === r.id ? { mine: true } : {}), ...(r.sample(m.by) ? { sample: true } : {}) }
}
const dress = async (r: Reader, t: Row, reacted: (of: string) => Reacted | undefined): Promise<Thread> => ({ id: t.id, people: t.people.flatMap((id): User[] => { const u = r.person(id); return u ? [u] : [] }), ...(t.group ? { group: true as const } : {}), ...(t.name ? { name: t.name } : {}),
  last: t.said[0] ? await message(r, t.said[0], reacted) : null, unread: t.said.filter((m) => m.by !== r.id && m.at > t.seen).length, ...(t.request ? { request: true as const } : {}), ...(t.mark?.muted ? { muted: true } : {}), ...(t.people.some(r.sample) ? { sample: true } : {}) })
const row = async (r: Reader, id: string): Promise<Row> => { const t = (await rows(r)).find((x) => x.id === id); if (!t) throw lost('That conversation'); return t }

/** The last spoken in first; requests are among them, marked. Signed out: none. */
export async function threads(cursor?: string | null): Promise<Page<Thread>> {
  const r = await reader(), of = await reactedTo(r)
  return dressed(paged(await rows(r), cursor, 20), (t) => dress(r, t, of))
}
export async function thread(id: string): Promise<Thread> { const r = await reader(); return dress(r, await row(r, id), await reactedTo(r)) }
/** Newest first. */
export async function messages(threadId: string, cursor?: string | null): Promise<Page<Message>> {
  const r = await reader(), t = await row(r, threadId), of = await reactedTo(r)
  return dressed(paged(t.said, cursor, 30), (m) => message(r, m, of))
}
/** The thread with exactly these people: the one there is, or a new one. */
export async function startThread(handles: string[], key?: string): Promise<Thread> {
  const r = await reader()
  signedIn(r)
  const people = [...new Set(handles)].map((h) => { const u = r.byHandle(h); if (!u || r.blocked(u.id)) throw lost('That driver'); return u }).filter((u) => u.id !== r.id)
  if (!people.length || people.length > GROUP_MAX - 1) throw no(`Write to one driver, or to ${GROUP_MAX - 1} at most.`)
  // Nothing leaves this browser: whoever came in a lap file would never read it (WEB-287).
  for (const u of people) if (byFile(u)) throw no(`${u.name} came in a lap file and reads no messages here. Send them a file.`)
  for (const u of people) if (!mayReach(r, u.id)) throw new SocialError('forbidden', `${u.name} doesn't take messages.`)
  const ids = people.map((u) => u.id).sort().join(), was = (await rows(r)).find((t) => !t.name && !!t.group === people.length > 1 && [...t.people].sort().join() === ids)
  if (was) return thread(was.id)
  const id = newId('th', key)
  await keptThreads.put({ id, by: r.id, people: people.map((u) => u.id), at: Date.now() })
  await marks.remove(`${r.id}|${id}`)
  return thread(id)
}
/** One of the reader's own; what the sample drivers have among themselves stays as it is. */
async function group(r: Reader, id: string): Promise<KeptThread> {
  signedIn(r)
  const t = await row(r, id), own = await keptThreads.get(id)
  if (!own) throw no('Sample drivers began this one. Begin one of your own.')
  if (!t.group) throw no('Only a group has a name and takes more drivers. Begin one.')
  return own
}
/** None: its people's names again. */
export async function nameThread(id: string, name: string): Promise<Thread> {
  await group(await reader(), id)
  const is = words(name, GROUP_NAME_MAX).replace(/\s+/g, ' ')
  await keptThreads.change(id, (was) => { if (!was) return was; const { name: _, ...t } = was; return is ? { ...t, name: is } : t })
  return thread(id)
}
export async function addToThread(id: string, handles: string[]): Promise<Thread> {
  const r = await reader(), t = await group(r, id), come = [...new Set(handles)].map((h) => { const u = r.byHandle(h); if (!u || r.blocked(u.id)) throw lost('That driver'); return u }).filter((u) => u.id !== r.id && !t.people.includes(u.id))
  if (t.people.length + come.length > GROUP_MAX - 1) throw no(`A group has ${GROUP_MAX} drivers at most.`)
  for (const u of come) if (byFile(u) || !mayReach(r, u.id)) throw new SocialError('forbidden', `${u.name} doesn't take messages.`)
  await keptThreads.change(id, (was) => was && { ...was, people: [...new Set([...was.people, ...come.map((u) => u.id)])] })
  return thread(id)
}
export async function send(threadId: string, m: MessageDraft): Promise<Message> {
  const r = await reader()
  signedIn(r)
  const t = await row(r, threadId), text = words(m.text, MESSAGE_MAX), id = newId('ms', m.key)
  if (!text && !m.attach) throw no('Write something first.')
  if (t.people.length && t.people.every((id) => byFile({ id }))) throw no(`${and(t.people.flatMap((id) => r.person(id)?.name ?? []))} reads no messages here. Send a file.`)
  if (m.attach && (await resolve(m.attach, r)).gone) throw lost('What you attached')
  const on = m.attach?.kind === 'compare' ? m.attach : null, talk = m.talk && on ? readTalk(m.talk, (p) => p === on.a || p === on.b) : null
  if (m.talk && (!talk || !talk.sound !== !m.sound)) throw no('That talk can’t be sent. Record it again.')
  // The sound first: a message never says it has one that is not there.
  if (talk && m.sound) await putSound(id, r.id, m.sound)
  await kept.change(id, (was) => was ?? { id, by: r.id, thread: t.id, at: Date.now(), text, ...(m.attach ? { attach: m.attach } : {}), ...(talk ? { talk } : {}), ...(m.replyTo ? { replyTo: m.replyTo } : {}) }).catch(async (e) => { if (m.sound) await dropSounds(id).catch(() => {}); throw e })
  if (t.request) await answerRequest(threadId, true)   // to answer is to accept
  return message(await reader(), (await kept.get(id))!, () => undefined)
}
/** The words go, and the voice; that something was said stays. Answers with how to bring it back, for as long as the page is open. */
export async function unsend(id: string): Promise<() => Promise<void>> {
  const r = await reader(), sound = await soundOf(id)
  let had: KeptMessage | undefined
  await kept.change(id, (was) => (was?.by === r.id && !was.deleted ? { id, by: (had = was).by, thread: was.thread, at: was.at, text: '', deleted: true } : was))
  if (had) await dropSounds(id)
  return async () => { if (!had) return; if (sound) await putSound(id, r.id, sound); await kept.change(id, (is) => (is?.deleted ? had : is)) }
}
export async function reactToMessage(id: string, what: Reaction | null): Promise<Reacted> {
  await react(`message:${id}`, what)
  return (await reactedTo(await reader()))(`message:${id}`) ?? { counts: {} }
}
async function mark(thread: string, f: (was: KeptMark) => KeptMark): Promise<void> {
  const r = await reader(), id = `${r.id}|${thread}`
  signedIn(r)
  await marks.change(id, (was) => f(was ?? { id, by: r.id, thread }))
}
export async function readThread(id: string, at: number): Promise<void> {
  const r = await reader()
  if (((await marks.get(`${r.id}|${id}`))?.seen ?? 0) < at) await mark(id, (m) => ({ ...m, seen: Math.max(at, m.seen ?? 0) }))
}
export const muteThread = (id: string, on = true): Promise<void> => mark(id, ({ muted: _, ...m }) => (on ? { ...m, muted: true } : m))
/** It is back when somebody writes there again. */
export const leaveThread = (id: string): Promise<void> => mark(id, (m) => ({ ...m, left: Date.now() }))
export const answerRequest = (id: string, accept: boolean): Promise<void> => (accept ? mark(id, (m) => ({ ...m, accepted: true })) : leaveThread(id))
/** Threads with something unread, muted ones and requests aside: the count on the navigation. */
export async function unreadThreads(): Promise<number> {
  const r = await reader()
  return (await rows(r)).filter((t) => !t.request && !t.mark?.muted && t.said.some((m) => m.by !== r.id && m.at > t.seen)).length
}
/** Which sample driver writes there next, and when it will be there: seen writing shortly before (WEB-220). */
export async function writing(threadId: string): Promise<{ who: User; at: number } | null> {
  const r = await reader(), t = (await rows(r)).find((x) => x.id === threadId)
  if (!t) return null
  const w = await worldOf(r), wrote = (await kept.list()).filter((m) => m.by === r.id && m.thread === threadId && !m.deleted).sort((a, b) => a.at - b.at).map((m): Wrote => ({ ...m, people: t.people }))
  const m = messagesScene(w, wrote).filter((x) => x.it.thread === threadId && x.at > w.now && visible(r, { by: x.by }, 'page')).sort((a, b) => a.at - b.at)[0], who = m && r.person(m.by)
  return who ? { who, at: m.at } : null
}
