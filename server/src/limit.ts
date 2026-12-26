// So often in so long, by person or by address. One statement, so that two at once are both counted.
import { SocialError } from '../../web/src/social/contracts'
import type { Ctx } from './ctx'
import { localAt } from './ready'
import { sql } from './sql'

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
/** And so often in a day, of what others are told of or have to look at (SRV-91), and of what fills the store: the limit of an hour or a minute, reached every time, is a flood by the evening. Far above
 *  what anybody does by hand. The first figure is an account's first day; it grows by itself, evenly, and is the second after a week (SRV-98): an account costs nothing to make. Defaults applied 2026-12-26 (docs/SAFETY.md). */
const A_DAY: Readonly<Record<string, readonly [first: number, full: number]>> = {
  message: [300, 3000], thread: [15, 100], comment: [80, 600], 'analysis-comment': [80, 600], tie: [100, 1000], report: [10, 100],
  share: [100, 1000], import: [100, 1000], blob: [400, 4000], club: [3, 20], challenge: [5, 40], 'take-out': [10, 10],
}
/** An account of its first week, or nobody's. */
const isNew = (c: Ctx): boolean => !c.me || c.now - c.me.since < 7 * DAY
/** What somebody may have by now, of `first` on the day the account was made and `full` a week later. */
export const grown = (c: Ctx, first: number, full: number): number => Math.round(first + (full - first) * Math.min(1, Math.max(0, c.me ? Math.floor((c.now - c.me.since) / DAY) / 7 : 0)))

interface More { /** What is said when it is reached. */ line?: string; /** How much of it this is. */ by?: number; /** Asking again soon is of no use: whatever goes on by itself stops ('forbidden'). */ over?: boolean }
/** What is refused is not written down, and costs next to nothing. */
export async function limit(c: Ctx, what: string, n: number, windowMs: number, whose = c.who || addressOf(c), { line = LOT, by = 1, over = false }: More = {}): Promise<void> {
  const at = Math.floor(c.now / windowMs), key = `${what}|${whose}|${at}`
  if (by > n || !(await c.one(sql`INSERT INTO limits (key, n, ends_at) VALUES (${key}, ${by}, ${(at + 1) * windowMs}) ON CONFLICT (key) DO UPDATE SET n = n + ${by} WHERE n + ${by} <= ${n} RETURNING n`))) throw new SocialError(over ? 'forbidden' : 'unavailable', line)
  const day = windowMs <= DAY && !what.endsWith('-day') ? A_DAY[what] : undefined
  if (day) {
    const most = grown(c, ...day), laps = what === 'share' || what === 'import'
    await limit(c, `${what}-day`, most, DAY, whose, laps ? { over: true, line: `${most} laps are the most in one day. More can come tomorrow.` } : {})
  }
}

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
/** Counted each time from here on; what is less by chance, one in fifty for all fifty: else the counting would cost more than what is counted. */
const EACH = 10_000, ONE_IN = 50
const dayOf = (c: Ctx): number => Math.floor(c.now / DAY), keys = (c: Ctx): { own: string; fresh: string; all: string; times: number } => { const { key, times } = lineOf(c), d = dayOf(c); return { own: `cost|${c.who}|${d}`, fresh: `cost-new|${key}|${d}`, all: `cost-all|${key}|${d}`, times } }

/** Before each question: so many a minute, and whether what came before it today was too dear. In one statement. `free`: what is about signing in and leaving goes on all the same, by limits of its own. */
export async function admit(c: Ctx, free: boolean): Promise<void> {
  const at = Math.floor(c.now / 6e4), most = c.me ? 1200 : 600, k = keys(c), of = (key: string) => sql`(SELECT n FROM limits WHERE key = ${key})`
  const r = await c.one<{ own: number | null; fresh: number | null; whole: number | null }>(sql`INSERT INTO limits (key, n, ends_at) VALUES (${`ask|${c.who || addressOf(c)}|${at}`}, 1, ${(at + 1) * 6e4}) ON CONFLICT (key) DO UPDATE SET n = n + 1 WHERE n < ${most}
    RETURNING ${of(k.own)} AS own, ${of(k.fresh)} AS fresh, ${of(k.all)} AS whole`)
  if (!r) throw new SocialError('unavailable', LOT)
  if (free) return
  const own = r.own ?? 0, line = (r.whole ?? 0) >= LINE_ALL * k.times || (isNew(c) && (r.fresh ?? 0) >= LINE_NEW * k.times)
  if (c.me && own >= grown(c, ...PERSON)) throw new SocialError('unavailable', 'You asked more of the server today than it can give one person. It goes on tomorrow.')
  if (line && (!c.me || own >= grown(c, ...FLOOR))) throw new SocialError('unavailable', c.me ? 'Your network asked more of the server today than it can give one. Try another connection, or tomorrow.' : 'Your network asked more of the server today than it can give one. Sign in to go on.')
}
/** The dearest there are, in tens of thousands of rows with 20,000 drivers in the store (`scripts/cost.mjs` on `many.mjs --city`): so many of them in one minute, for they hold up everybody else's as well. */
const DEAR: Readonly<Record<string, number>> = {
  'social/explore': 19, 'more/boards/found': 10, 'social/trackPages': 9, 'social/search': 9, 'more/boards/records': 7, 'social/records': 5, 'more/boards/people': 5, 'more/boards/drivers': 5, 'social/rivals': 5, 'social/challenges': 5,
}
const DEAR_A_MINUTE = 600, DEAR_A_LINE = 1200
export async function dear(c: Ctx, path: string, args: readonly unknown[]): Promise<void> {
  const by = path === 'social/recordBook' ? (args[0] ? 0 : 94) : path === 'social/feed' ? ((args[1] as { sort?: unknown } | null | undefined)?.sort === 'pace' ? 13 : 0) : Object.hasOwn(DEAR, path) ? DEAR[path]! : 0
  if (!by) return
  await limit(c, 'dear', DEAR_A_MINUTE, 6e4, undefined, { by })
  // Accounts cost nothing to make: with eight of them one had eight times as much. Who was there before a week ago is not held up by them.
  if (isNew(c)) { const { key, times } = lineOf(c); await limit(c, 'dear-line', DEAR_A_LINE * times, 6e4, key, { by }) }
}
/** After each, however it ended: what it cost, to whoever asked and to the line they are on. */
export function charge(c: Ctx): void {
  const is = c.read + ROW_WRITTEN * Math.min(c.wrote, WRITTEN_MOST) + REQUEST, each = is >= EACH
  if (!each && Math.random() * ONE_IN >= 1) return
  const n = each ? is : is * ONE_IN, k = keys(c), ends = (dayOf(c) + 1) * DAY
  c.later(c.batch([...(c.me ? [k.own] : []), ...(isNew(c) ? [k.fresh] : []), k.all].map((key) => sql`INSERT INTO limits (key, n, ends_at) VALUES (${key}, ${n}, ${ends}) ON CONFLICT (key) DO UPDATE SET n = n + ${n}`)))
}

// ---- room
/** What films one line may send in a day: of accounts of their first week, and in all. */
const SENT_NEW = 10e9, SENT_ALL = 30e9
export async function maySend(c: Ctx, bytes: number): Promise<void> {
  const { key, times } = lineOf(c), line = 'Your network sent all the videos today that one may send in a day. Try another connection, or tomorrow.'
  if (isNew(c)) await limit(c, 'sent-new', SENT_NEW * times, DAY, key, { by: bytes, line, over: true })
  await limit(c, 'sent', SENT_ALL * times, DAY, key, { by: bytes, line, over: true })
}
/** So many accounts are made from one line in a day. More than an evening at a track brings. */
export const mayJoin = (c: Ctx): Promise<void> => { const { key, times } = lineOf(c); return limit(c, 'join-up', 50 * times, DAY, key, { line: 'Many new accounts were made from your network today. Try another connection, or tomorrow.' }) }
