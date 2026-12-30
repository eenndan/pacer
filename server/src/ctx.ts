// What a request has: who asks, when, and the way to the database. Passed on, never kept in a module: an isolate answers many at once.
import { SocialError, type User } from '../../web/src/social/contracts'
import { nowOf, zoneOf } from './clock'
import { kindOf, told } from './log'
import { isFull, Sql, sql } from './sql'

export interface Env {
  DB: D1Database
  MEDIA: R2Bucket
  ASSETS: Fetcher
  LIVE: DurableObjectNamespace<import('./live').Live>
  /** 'local' opens what only a developer may have (sign in by name, the mail's text on the screen). Anything else shuts it. */
  STAGE: string
  // What a release needs besides (ready.ts); on a developer's machine there is none of it.
  EMAIL?: SendEmail
  MAIL_FROM?: string
  /** A secret of the host's: what short things (the six digits, an address) are hashed with, so that whoever has the database cannot try them all. */
  CODE_KEY?: string
  TERMS_URL?: string
  PRIVACY_URL?: string
  /** Which wording that is: with another one everybody is asked again as they sign in. */
  TEXTS_VERSION?: string
  LEAST_AGE?: string
  /** A secret: the host's own key for notices on a closed device, a P-256 key as JSON (push.ts; `node scripts/push_key.mjs`). Without it there are none. */
  PUSH_KEY?: string
  /** Where people can write to who runs this: shown on "Report a problem". */
  CONTACT_MAIL?: string
  /** Cloudflare's own checks, for strangers (check.ts): both of Turnstile's or neither; a secret, the second. */
  TURNSTILE_SITE_KEY?: string
  TURNSTILE_SECRET?: string
  /** A stand-in for it on this machine, for trying. */
  TURNSTILE_AT?: string
  /** Requests from one address: to `/api/`, and to `/media/`. */
  RATE?: RateLimit
  RATE_MEDIA?: RateLimit
  /** Days without a view after which only the small film stays, or only the cover; not set: never (domains/laps/films.ts). */
  FILMS_SMALL_AFTER?: string
  FILMS_COVER_AFTER?: string
  /** Bytes a database holds at the most, where that is not D1's own (limit.ts `most`): for trying what happens near it. */
  DB_MOST?: string
  /** The migrations this Worker was made with, by name, a space between (scripts/release.mjs): before all are in the database nothing is answered (ready.ts). */
  NEEDS?: string
}
export interface Me { id: string; user: User; /** Staff may see reports and hide things. */ staff: boolean; /** When the account was made. */ since: number; /** Which wording of the texts they accepted. */ texts?: string | null }

/** What lays something of whoever asks into the database; not what is worked out for everybody by whoever comes first (finds.ts, duels.ts). */
const OWN = /^\s*(INSERT|UPDATE)(?! (OR IGNORE )?INTO (finds|parts|corner_scores)\b)/

export class Ctx {
  /** One moment for the whole request, epoch ms. */
  readonly now: number
  /** Minutes from the world's clock to the reader's (clock.ts); null: not said. */
  readonly zone: number | null
  /** Somebody staff has shut out, or who did not accept a new version of the texts, and who showed just now who they are: signed in for nothing but taking everything out and closing (domains/account.ts). */
  shut: Ctx | null = null
  /** The browser keeps the cookie of a session that is no more: it was signed out from elsewhere, for a browser forgets it when its time is up. */
  ended = false
  /** Whose Activity something was laid into (news.ts `say`). */
  readonly told = new Set<string>()
  /** The same, where it is of a moment before this one, by which it could not be found again (hears.ts `toldNow`). */
  readonly surely = new Set<string>()
  constructor(readonly env: Env, readonly me: Me | null, readonly req: Request, private readonly exec: Pick<ExecutionContext, 'waitUntil'>, readonly session: string | null = null, private readonly laid: (q: Sql) => Sql = (q) => q) { this.now = nowOf(env, req); this.zone = zoneOf(req) }
  /** The same moment as somebody else would have it: for what they may still see (domains/people/reports.ts). Nothing is answered by it, but to one who looks at their own page as others see it: `laid` is what each statement is made into then (look.ts). */
  as(me: Me | null, laid?: (q: Sql) => Sql): Ctx { return new Ctx(this.env, me, this.req, this.exec, null, laid) }
  /** What somebody was asked as cost, to whoever asked. */
  add(c: Ctx): void { this.read += c.read; this.wrote += c.wrote; this.size = Math.max(this.size, c.size); this.cost.push(...c.cost) }
  /** The reader's id; '' signed out, which is nobody's. */
  get who(): string { return this.me?.id ?? '' }
  /** What each statement read, wrote and took, with how it begins (never what was asked with); on a developer's machine alone (index.ts, scripts/cost.mjs). */
  readonly cost: [read: number, wrote: number, ms: number, text: string][] = []
  /** Rows read and written so far, for what this question costs whoever asks (limit.ts `charge`). */
  read = 0
  wrote = 0
  /** Bytes of what was written, as it was given; and how large the database is by now. */
  stored = 0
  size = 0
  /** Bytes the question came with, and what of them was counted before it was answered (limit.ts `layIn`). */
  came = 0
  taken = 0
  /** Nothing is asked to be saved: what is written on the way (what was worked out, for the next who asks) may stay away where the database is full, and the answer comes all the same (SRV-102). */
  reads = false
  private async spared<R>(p: Promise<R>, none: R): Promise<R> { try { return await p } catch (e) { if (this.reads && isFull(e)) return none; throw e } }
  private at = (was: Sql): D1PreparedStatement => { const q = this.laid(was); return this.env.DB.prepare(q.text).bind(...q.args) }
  private took<R extends D1Result>(q: Sql, r: R): R { this.read += r.meta.rows_read; this.wrote += r.meta.rows_written; this.size = r.meta.size_after; if (r.meta.changes && OWN.test(q.text)) this.stored += [...new Set(q.args)].reduce<number>((n, x) => n + (typeof x === 'string' ? x.length > 500 ? new TextEncoder().encode(x).length : x.length : 0), 0); if (this.env.STAGE === 'local') this.cost.push([r.meta.rows_read, r.meta.rows_written, r.meta.duration, q.text]); return r }
  async all<T>(q: Sql): Promise<T[]> { return this.took(q, await this.at(q).all<T>()).results }
  async one<T>(q: Sql): Promise<T | null> { return (await this.all<T>(q))[0] ?? null }
  /** Rows changed. */
  async run(q: Sql): Promise<number> { return this.spared(this.at(q).run().then((r) => this.took(q, r).meta.changes), 0) }
  /** All or nothing, in this order: whatever belongs together goes through here. Answers with the rows changed by each. */
  async batch(qs: readonly Sql[]): Promise<number[]> { return qs.length ? this.spared(this.env.DB.batch(qs.map(this.at)).then((all) => all.map((r, i) => this.took(qs[i]!, r).meta.changes)), qs.map(() => 0)) : [] }
  /** After the answer is out. What fails there is logged. */
  later(p: Promise<unknown>): void { this.exec.waitUntil(p.catch((e) => this.failed('later', e))) }
  /** Counted for staff, by the hour (health.ts). `what`: a name of ours (log.ts `nameOf`). Where that itself fails there is the log. */
  count(kind: 'error' | 'slow', what: string, ms = 0): void {
    this.exec.waitUntil(this.run(sql`INSERT INTO health (hour, kind, what, n, worst, last_at) VALUES (${Math.floor(this.now / 36e5)}, ${kind}, ${what}, 1, ${Math.round(ms)}, ${this.now}) ON CONFLICT DO UPDATE SET n = n + 1, worst = MAX(worst, excluded.worst), last_at = excluded.last_at`).catch(() => {}))
  }
  /** Into the log, and counted. */
  failed(at: string, e: unknown, more: Record<string, string> = {}): void {
    console.error(JSON.stringify({ at, ...more, ...told(e) }))
    this.count('error', `${kindOf(e)} | ${more.step ? `${at}: ${more.step}` : at}`)
  }
}
export const need = (c: Ctx): Me => { if (!c.me) throw new SocialError('signed-out', 'Sign in first.'); return c.me }
export const lost = (what = 'That'): SocialError => new SocialError('not-found', `${what} isn't here any more.`)
export const no = (line: string): SocialError => new SocialError('invalid', line)
export const mayNot = (line = 'That is not yours to change.'): SocialError => new SocialError('forbidden', line)
/** An id or a handle to look for: what is no text is nobody's ('' is found nowhere). */
export const wordIn = (v: unknown): string => (typeof v === 'string' && v.length <= 200 ? v : '')
/** A new id. With a client's key (KEY_RE) it is the same again for the same person, so that a repeated request makes nothing twice. */
export const newId = (prefix: string, c?: Ctx, key?: string): string => (key ? `${prefix}-${c!.who.slice(2, 10)}-${key}` : `${prefix}-${crypto.randomUUID()}`)

/** Pages: an opaque cursor of the last row's sort values. A cursor somebody made up is 'invalid'. */
export const cursorOf = (...v: (string | number)[]): string => btoa(JSON.stringify(v)).replace(/=+$/, '')
export function cursorIn(c: string | null | undefined, n: number): (string | number)[] | null {
  if (!c) return null
  try { const v = JSON.parse(atob(c)) as unknown; if (Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'string' || Number.isFinite(x))) return v } catch { /* below */ }
  throw no('That page is not there.')
}

/** Bytes that were sent ahead with PUT /api/blob; in an argument they stand where the page gave a Blob. */
export class Sent { constructor(readonly key: string, readonly size: number, readonly type: string) {} }
export const sent = (v: unknown): Sent => { if (v instanceof Sent) return v; throw no('The file did not come.') }

/** The server's side of an interface of the pages: the same arguments after the context, the same answers. */
export type Impl<T> = { [K in keyof T as T[K] extends (...a: never[]) => Promise<unknown> ? K : never]: T[K] extends (...a: infer A) => infer R ? (c: Ctx, ...a: A) => R : never }
