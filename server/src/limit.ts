// So often in so long, by person or by address. One statement, so that two at once are both counted.
import { SocialError } from '../../web/src/social/contracts'
import type { Ctx } from './ctx'
import { COMMUNITY, MORE, SOCIAL } from './methods'
import { localAt } from './ready'
import { sql, type Sql, isFull } from './sql'

/** Where a request comes from. Cloudflare's edge says it, and refuses a visitor who sends the header along (error 1000; docs/DEPLOY.md, section 0): it is believed
 *  where the edge was, which `cf` shows, a thing no request can bring with it. Without either all are one, with one limit. On a developer's machine whoever
 *  asks may say. Of an IPv6 address the network: one line has 2^64 of them. */
export function addressOf(c: Ctx): string {
  const ip = ((c.req.cf || localAt(c.env, c.req) ? c.req.headers.get('cf-connecting-ip') : null) ?? 'nobody').slice(0, 60).toLowerCase()
  if (!ip.includes(':') || ip.includes('.')) return ip
  const [a = '', b] = ip.split('::'), from = a.split(':').filter(Boolean), to = (b ?? '').split(':').filter(Boolean)
  return [...from, ...(b === undefined ? [] : Array<string>(Math.max(0, 8 - from.length - to.length)).fill('0')), ...to].slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':')
}
/** The line it is on, wider than `addressOf`: whoever has one address of such a block often has all of it. For what is counted for one receiver, where few others there want the same. */
export function networkOf(c: Ctx): string {
  const at = addressOf(c), v4 = /^(\d+\.\d+\.\d+)\.\d+$/.exec(at)
  return v4 ? v4[1]! : at.split(':').slice(0, 3).join(':')
}
/** Whom the limits of a whole line go by: an IPv4 address, or a /48 of IPv6, for that is what one customer of a host may have, 65,536 networks of it. `times`: so many households may share one of those. */
const lineOf = (c: Ctx): { key: string; times: number } => { const at = addressOf(c); return at.includes(':') ? { key: networkOf(c), times: 3 } : { key: at, times: 1 } }

const DAY = 864e5
export const LOT = 'That was a lot at once. Try again in a while.'
/** Of a day's: an organiser waited a minute, then four, for what comes back at midnight UTC (SRV-101). */
const LOT_DAY = 'That was a lot for one day. Try again tomorrow.'
/** When it goes again, by what is counted: "in a while" was a minute to who read it (SRV-101). */
const lotOf = (ms: number): string => (ms > 36e5 ? LOT_DAY : LOT.replace('a while', ms <= 6e4 ? 'a minute' : ms <= 9e5 ? '15 minutes' : 'an hour'))
/** And so often in a day, of what others are told of or have to look at (SRV-91), and of what fills the store: the limit of an hour or a minute, reached every time, is a flood by the evening. Far above
 *  what anybody does by hand. The first figure is an account's first day; it grows by itself, evenly, and is the second after a week (SRV-98): an account costs nothing to make. Defaults applied 2026-12-26 (docs/SAFETY.md). */
const A_DAY: Readonly<Record<string, readonly [first: number, full: number]>> = {
  message: [300, 3000], thread: [15, 100], comment: [80, 600], 'analysis-comment': [80, 600], tie: [100, 1000], report: [10, 100],
  share: [100, 1000], blob: [400, 4000], club: [3, 20], 'club-tell': [4, 12], 'club-change': [10, 30], 'club-remind': [4, 12], 'club-answer': [40, 200], challenge: [5, 40], 'take-out': [10, 10],
}
/** An account of its first week, or nobody's. */
const isNew = (c: Ctx): boolean => !c.me || c.now - c.me.since < 7 * DAY
/** What somebody may have by now, of `first` on the day the account was made and `full` a week later. */
export const grown = (c: Ctx, first: number, full: number): number => Math.round(first + (full - first) * Math.min(1, Math.max(0, c.me ? Math.floor((c.now - c.me.since) / DAY) / 7 : 0)))

interface More { /** What is said when it is reached. */ line?: string; /** How much of it this is. */ by?: number; /** Asking again soon is of no use: whatever goes on by itself stops ('forbidden'). */ over?: boolean }
interface Row { key: string; /** So much of it now. */ n: number; most: number; ends: number }
/** All of them or none, in one statement (SRV-99): two at once are both counted, and what is refused is not written down and costs next to nothing. */
async function take(c: Ctx, rows: readonly Row[]): Promise<boolean> {
  if (rows.some((r) => r.n > r.most)) return false
  // Reading goes on in a database that is full, uncounted; whatever else is counted here stays shut, or codes could be guessed without end.
  try { return await taken(c, rows) } catch (e) { if (c.reads && isFull(e)) return true; throw e }
}
async function taken(c: Ctx, rows: readonly Row[]): Promise<boolean> {
  const [r] = rows
  if (rows.length === 1) return !!(await c.one(sql`INSERT INTO limits (key, n, ends_at) VALUES (${r!.key}, ${r!.n}, ${r!.ends}) ON CONFLICT (key) DO UPDATE SET n = n + ${r!.n} WHERE n + ${r!.n} <= ${r!.most} RETURNING n`))
  const all = rows.slice(1).reduce((q, x) => sql`${q}, (${x.key}, ${x.n}, ${x.most}, ${x.ends})`, sql`(${r!.key}, ${r!.n}, ${r!.most}, ${r!.ends})`)
  return !!(await c.one(sql`WITH t (key, by, most, ends_at) AS (VALUES ${all}) INSERT INTO limits (key, n, ends_at) SELECT key, by, ends_at FROM t WHERE NOT EXISTS (SELECT 1 FROM t JOIN limits l ON l.key = t.key WHERE l.n + t.by > t.most) ON CONFLICT (key) DO UPDATE SET n = n + excluded.n RETURNING n`))
}
export async function limit(c: Ctx, what: string, n: number, windowMs: number, whose = c.who || addressOf(c), { line = lotOf(windowMs), by = 1, over = false }: More = {}): Promise<void> {
  const row = (name: string, most: number, ms: number): Row => { const w = Math.floor(c.now / ms); return { key: `${name}|${whose}|${w}`, n: by, most, ends: (w + 1) * ms } }, own = row(what, n, windowMs)
  // A lap out of a file is a lap.
  const laps = what === 'share' || what === 'import', day = windowMs <= DAY && !what.endsWith('-day') ? A_DAY[laps ? 'share' : what] : undefined, most = day ? grown(c, ...day) : 0
  if (await take(c, day ? [own, { ...row(`${laps ? 'share' : what}-day`, most, DAY), n: 1 }] : [own])) return
  // Which of the two it was: the shorter first, for that one is over sooner.
  if (day && by <= n && ((await c.one<{ n: number }>(sql`SELECT n FROM limits WHERE key = ${own.key}`))?.n ?? 0) + by <= n) throw laps ? new SocialError('forbidden', `${most} laps are the most in one day. More can come tomorrow.`) : new SocialError('unavailable', LOT_DAY)
  throw new SocialError(over ? 'forbidden' : 'unavailable', line)
}

/** So much of it there was in this window. */
export const counted = async (c: Ctx, what: string, windowMs: number, whose: string): Promise<number> => (await c.one<{ n: number }>(sql`SELECT n FROM limits WHERE key = ${`${what}|${whose}|${Math.floor(c.now / windowMs)}`}`))?.n ?? 0
/** What was asked for came to nothing: it takes no part of what one may have. */
export const giveBack = (c: Ctx, what: string, windowMs: number): Promise<number> => c.run(sql`UPDATE limits SET n = n - 1 WHERE n > 0 AND key IN (${`${what}|${c.who}|${Math.floor(c.now / windowMs)}`}, ${`${what}-day|${c.who}|${Math.floor(c.now / DAY)}`})`)

// ---- what questions cost (SRV-98). D1 bills by rows read and written, and answers one question at a time: a thousand cheap questions are less than one dear one. Counted in rows read, a row written as a
// thousand of them and a request as 300, by what each costs (docs/DEPLOY.md, section 5): a million million of them are $1,000.
/** More written rows than this are not of the question itself: whoever asks first after a change has a table worked out for everybody (finds.ts, held.ts). */
const ROW_WRITTEN = 1000, WRITTEN_MOST = 100, REQUEST = 300, M = 1e6
/** A day of one person: the first, and after a week. With 20,000 drivers in the store every page there is, once each, reads 2.6 million (`scripts/cost.mjs --once`). */
const PERSON = [60 * M, 150 * M] as const
/** A day of one line: all who are signed out and all new accounts on it together; and everybody. */
const LINE_NEW = 600 * M, LINE_ALL = 2000 * M
/** What somebody has left where others used up what the line has. */
const FLOOR = [5 * M, 20 * M] as const
/** What a day may lay into the database, in bytes: it holds 10 GB and cannot be made larger (health.ts says when it fills), so this is dearer than money. A lap is 12 KB, one of the finest there can be 90. Of one person on
 *  the first day and after a week; of a line's new accounts together; of all on it. */
const STORED = [10 * M, 100 * M] as const, STORED_NEW = 60 * M, STORED_ALL = 300 * M
/** The most a D1 database holds; it cannot be raised (docs/DEPLOY.md, section 4). */
export const most = (env: Ctx['env']): number => +(env.DB_MOST ?? 0) || 10_000 * M
/** So full of that, that nobody new lays more into it; and that nobody at all saves anything long, for signing in, leaving and every short word need the rest (SRV-102). */
const FULL = 0.9, FULL_ALL = 0.95
export const NO_ROOM = 'There is no room on this server to save anything more just now. What is here can still be read, taken along and deleted.'
/** What a question cost is written down by chance, the dearer the likelier, and then for all that were not: in steps of a quarter of a million, the most that one is counted for too much, where a day has sixty million and more, and five
 *  where the line has used up its own. The mean is what it cost; of those five, one in four thousand is held to be at the end at two, and one in fifty at three. It was one in fifty, and each from 10,000 on, which a press on Like is for its eleven rows: with
 *  every tenth question of a minute the counting was a third of all that an evening cost (SRV-99.32). Bytes from `EACH_BYTE` on are counted each time. */
const STEP = M / 4, ONE_IN = 200, EACH_BYTE = 2000
const dayOf = (c: Ctx): number => Math.floor(c.now / DAY)
/** The rows a question is counted in: `cost` and `stored`, each of whoever asks, of the line's guests and new accounts, and of all on it. */
function keys(c: Ctx) {
  const { key, times } = lineOf(c), d = dayOf(c), of = (what: string) => ({ own: `${what}|${c.who}|${d}`, fresh: `${what}-new|${key}|${d}`, all: `${what}-all|${key}|${d}` })
  return { cost: of('cost'), stored: of('stored'), line: key, times }
}
const at = (key: string): Sql => sql`COALESCE((SELECT n FROM limits WHERE key = ${key}), 0)`
/** Whether the day is over for who asks: asked in the statement that lets a question in, so that one which is refused writes nothing. */
export function over(c: Ctx, writes = false): Sql {
  const { cost: k, stored: s, times } = keys(c), fresh = isNew(c)
  const line = sql`(${at(k.all)} >= ${LINE_ALL * times} ${fresh ? sql`OR ${at(k.fresh)} >= ${LINE_NEW * times}` : sql``})`
  return sql`(${c.me ? sql`${at(k.own)} >= ${grown(c, ...PERSON)} OR (${at(k.own)} >= ${grown(c, ...FLOOR)} AND ${line})` : line}
    ${writes && c.me ? sql`OR ${at(s.own)} >= ${grown(c, ...STORED)} OR ${at(s.all)} >= ${STORED_ALL * times} ${fresh ? sql`OR ${at(s.fresh)} >= ${STORED_NEW * times}` : sql``}` : sql``})`
}
/** Whether a question may change something; one there is not may not. */
export const writes = (path: string): boolean => { const [kind, a = '', b = ''] = path.split('/'), all: Record<string, Record<string, string>> = kind === 'community' ? COMMUNITY : kind === 'more' ? MORE : { [a]: SOCIAL }; return Object.hasOwn(all, a) && Object.hasOwn(all[a]!, kind === 'social' ? a : b) && all[a]![kind === 'social' ? a : b] === 'writes' }
/** What signing in, looking after the account and leaving need, and to report a problem: they go on when the day is over for whoever asks (limit.ts). */
export const FREE: ReadonlySet<string> = new Set([...['state', 'sendCode', 'enterCode', 'passkeyChallenge', 'enterPasskey', 'accept', 'refuse', 'sessions', 'endSession', 'takeOut', 'object', 'close', 'comeBack'].map((m) => `more/account/${m}`), 'social/signOut', 'social/me', 'more/notices/about', 'more/notices/tell'])
/** Of the questions of a minute every twentieth is written down, for all twenty: counted here in between, by each instance for itself, so that one has at most nineteen more a minute with each, of 1,200, and nobody is turned away before their time. As many for all who are signed out at one address: Search asks four at each rest of the letters, and with 600 a guest who typed for half a minute was refused (SRV-99.35). (By
 *  chance, as `charge` does it, somebody who asked 514 was taken for 600.) Each was a row written, which costs as much as a thousand read: more than all that the questions themselves read (SRV-99.23). */
const ASKED_IN = 20, ASKS = 1200, asked = { min: 0, n: new Map<string, number>() }
function isWritten(key: string, min: number): boolean {
  if (asked.min !== min) { asked.min = min; asked.n.clear() }
  const n = (asked.n.get(key) ?? 0) + 1
  asked.n.set(key, n)
  return n % ASKED_IN === 0
}
/** Before each question, and each file that is sent: so many a minute, and whether what came before it today was too dear. `free`: what is about signing in and leaving goes on all the same, a few a minute. */
export async function admit(c: Ctx, { free = false, writes = false } = {}): Promise<void> {
  const min = Math.floor(c.now / 6e4), most_ = ASKS, key = `ask|${c.who || addressOf(c)}|${min}`, asks = (): Promise<unknown> => c.one(sql`SELECT 1 AS n WHERE NOT ${over(c, writes)} AND ${at(key)} < ${most_}`)
  // Where nothing more can be written down, what this instance counted itself still holds.
  if (!(isWritten(key, min) ? await c.one(sql`INSERT INTO limits (key, n, ends_at) SELECT ${key}, ${ASKED_IN}, ${(min + 1) * 6e4} WHERE NOT ${over(c, writes)} ON CONFLICT (key) DO UPDATE SET n = n + ${ASKED_IN} WHERE n < ${most_} RETURNING n`).catch((e: unknown) => { if (isFull(e)) return (asked.n.get(key) ?? 0) < most_ && asks(); throw e }) : await asks())) {
    const k = keys(c), r = (await c.one<{ cost: number; line: number; stored: number }>(sql`SELECT ${over(c)} AS cost, ${over(c, writes)} AS stored, ${at(k.cost.own)} < ${grown(c, ...PERSON)} AS line`))!
    if (!r.stored) throw new SocialError('unavailable', LOT)
    // The line's first: of IPv6 it has 65,536 networks, and each would have a row of its own.
    if (free) { await limit(c, 'free-line', 300, 6e4, k.line); await limit(c, 'free', 60, 6e4); return }
    // Not "try again": whatever goes on by itself stops.
    throw new SocialError('forbidden', !r.cost ? ENOUGH : !r.line ? 'You asked more of the server today than it can give one person. It goes on tomorrow.'
      : `Your network asked more of the server today than it can give one. ${c.me ? 'Try another connection, or tomorrow.' : 'Sign in to go on.'}`)
  }
  if (writes && isNew(c) && c.size > FULL * most(c.env)) throw new SocialError('forbidden', 'There is no room for new accounts to save anything just now.')
}
const ENOUGH = 'You saved as much today as one day has room for. More can come tomorrow.'
/** Before a question that writes something long is done: its bytes are taken from the day of whoever asks and of their line, all of them or none. `admit` was before they came, and many may have been let in and held open
 *  since. What it truly laid in is put right afterwards (`charge`). */
export async function layIn(c: Ctx): Promise<void> {
  if (!c.me || c.came < EACH_BYTE) return
  if (c.size > FULL_ALL * most(c.env)) throw new SocialError('forbidden', NO_ROOM)
  const { stored: s, times } = keys(c), n = c.came, row = (key: string, most: number): Row => ({ key, n, most, ends: (dayOf(c) + 1) * DAY })
  if (!(await take(c, [row(s.own, grown(c, ...STORED)), ...(isNew(c) ? [row(s.fresh, STORED_NEW * times)] : []), row(s.all, STORED_ALL * times)]))) throw new SocialError('forbidden', ENOUGH)
  c.taken = n
}
/** The dearest there are, in tens of thousands of rows with 20,000 drivers in the store (`scripts/cost.mjs` on `many.mjs --city`): so many of them in one minute, for they hold up everybody else's as well.
 *  What Search asks as one types comes up to 300 times a minute (its `REST`) and counts 2 at the most, or whoever types is refused (SRV-99.35; `try/costs.mjs`). */
const DEAR: Readonly<Record<string, number>> = {
  'social/explore': 19, 'more/boards/meet': 9, 'more/boards/found': 2, 'social/trackPages': 9, 'more/boards/pages': 9, 'more/boards/where': 2, 'more/boards/tracks': 1, 'social/search': 2, 'more/boards/records': 7, 'social/records': 5, 'more/boards/people': 1, 'more/boards/drivers': 1, 'social/rivals': 5, 'social/challenges': 5,
}
const DEAR_A_MINUTE = 600, DEAR_A_LINE = 2400
/** The size of that store: in a smaller one they read less, and count for less. */
const DEAR_AT = 1500 * M
export async function dear(c: Ctx, path: string, args: readonly unknown[]): Promise<void> {
  const is = path === 'social/recordBook' ? (args[0] ? 0 : 94) : path === 'social/feed' ? ((args[1] as { sort?: unknown } | null | undefined)?.sort === 'pace' ? 13 : 0) : Object.hasOwn(DEAR, path) ? DEAR[path]! : 0
  if (!is) return
  const by = Math.max(1, Math.round(is * Math.min(1, c.size / DEAR_AT)))
  await limit(c, 'dear', DEAR_A_MINUTE, 6e4, undefined, { by })
  // Accounts cost nothing to make: with eight of them one had eight times as much. Who was there before a week ago is not held up by them.
  if (isNew(c)) { const { key, times } = lineOf(c); await limit(c, 'dear-line', DEAR_A_LINE * times, 6e4, key, { by }) }
}
/** What reading a file costs beside the rows. */
export const FILE = 360
/** After each, however it ended: what it cost, and what it laid into the database, to whoever asked and to the line they are on. Said twice, only what came since is counted. */
export function charge(c: Ctx, more = 0): void {
  const is = c.read + ROW_WRITTEN * Math.min(c.wrote, WRITTEN_MOST) + REQUEST + more, bytes = c.stored - c.taken, chance = c.stored >= EACH_BYTE || c.taken > 0 ? 1 : Math.min(1, Math.max(is / STEP, 1 / ONE_IN))
  c.read = c.wrote = c.stored = c.taken = 0
  if (Math.random() >= chance) return
  const k = keys(c), ends = (dayOf(c) + 1) * DAY, of = (x: { own: string; fresh: string; all: string }, n: number) => (n ? [...(c.me ? [x.own] : []), ...(isNew(c) ? [x.fresh] : []), x.all].map((key) => ({ key, n: Math.round(n / chance) })) : [])
  c.later(c.batch([...of(k.cost, is), ...of(k.stored, bytes)].map(({ key, n }) => sql`INSERT INTO limits (key, n, ends_at) VALUES (${key}, ${n}, ${ends}) ON CONFLICT (key) DO UPDATE SET n = n + ${n}`)))
}

// ---- room
/** What films one line may have sent in a day, by accounts of their first week and in all; and what each person may send whatever others there did: some six laps. */
const SENT_NEW = 10e9, SENT_ALL = 30e9, SENT_OWN = 250e6
/** Once there is room for it with whoever sends it. Answers with what gives it back, where it does not come. */
export async function maySend(c: Ctx, bytes: number): Promise<() => Promise<unknown>> {
  if (await limit(c, 'sent-own', SENT_OWN, DAY, c.who, { by: bytes }).then(() => true, (e) => { if (e instanceof SocialError) return false; throw e })) return async () => {}
  const { key, times } = lineOf(c), line = 'Your network sent all the videos today that one may send in a day. Try another connection, or tomorrow.', d = dayOf(c), back = (what: string) => c.run(sql`UPDATE limits SET n = n - ${bytes} WHERE key = ${`${what}|${key}|${d}`}`)
  const fresh = isNew(c), row = (what: string, most: number): Row => ({ key: `${what}|${key}|${d}`, n: bytes, most: most * times, ends: (d + 1) * DAY })
  // Both or neither: what the line has no room for takes nothing of what its new accounts have together.
  if (!(await take(c, [...(fresh ? [row('sent-new', SENT_NEW)] : []), row('sent', SENT_ALL)]))) throw new SocialError('forbidden', line)
  return async () => { if (fresh) await back('sent-new'); await back('sent') }
}
/** So many codes are sent for one line in a day: each is a mail that is paid for. */
export const mayMail = (c: Ctx): Promise<void> => { const { key, times } = lineOf(c); return limit(c, 'code-line-day', 300 * times, DAY, key, { line: 'Many codes were sent to your network today. Try another connection, or tomorrow. A passkey still works.' }) }
/** So many problems are told in a day (domains/people/notices.ts): each is up to 13 KB in the database and a person's time. A whole paddock may stand behind one address, so a line has a hundred, which is a megabyte; of IPv6 it is the line
 *  and not its networks, for a customer has 65,536 of those. Who has an account has ten of their own, and after a week nobody else on the line counts for them. */
export async function mayTell(c: Ctx): Promise<void> {
  const { key, times } = lineOf(c)
  if (c.me) { await limit(c, 'notice', 5, 36e5, c.who); await limit(c, 'notice-own', 10, DAY, c.who, { line: 'You reported many problems today. More can come tomorrow.' }) } else await limit(c, 'notice', 60, 36e5, addressOf(c))
  if (isNew(c)) await limit(c, 'notice-line', 100 * times, DAY, key, { line: 'Many problems were reported from your network today. Try another connection, or tomorrow.' })
}
/** So many accounts are made from one line in a day. Phones share one, by the thousand: what keeps a flood off is what a line's new accounts may do together, above. Not said before the code is right, for it would tell who has an account. */
export const mayJoin = (c: Ctx): Promise<void> => { const { key, times } = lineOf(c); return limit(c, 'join-up', 200 * times, DAY, key, { line: 'Many new accounts were made from your network today. Try another connection, or tomorrow.' }) }
