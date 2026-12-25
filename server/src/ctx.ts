// What a request has: who asks, when, and the way to the database. Passed on, never kept in a module: an isolate answers many at once.
import { SocialError, type User } from '../../web/src/social/contracts'
import { told } from './log'
import { Sql } from './sql'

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
}
export interface Me { id: string; user: User; /** Staff may see reports and hide things. */ staff: boolean }

export class Ctx {
  /** One moment for the whole request, epoch ms. */
  readonly now = Date.now()
  /** Somebody staff has shut out, or who did not accept a new version of the texts, and who showed just now who they are: signed in for nothing but taking everything out and closing (domains/account.ts). */
  shut: Ctx | null = null
  /** Whose Activity something was laid into (news.ts `say`). */
  readonly told = new Set<string>()
  constructor(readonly env: Env, readonly me: Me | null, readonly req: Request, private readonly exec: Pick<ExecutionContext, 'waitUntil'>, readonly session: string | null = null) {}
  /** The reader's id; '' signed out, which is nobody's. */
  get who(): string { return this.me?.id ?? '' }
  /** What each statement read, wrote and took, with how it begins (never what was asked with); on a developer's machine alone (index.ts, scripts/cost.mjs). */
  readonly cost: [read: number, wrote: number, ms: number, text: string][] = []
  private at = (q: Sql): D1PreparedStatement => this.env.DB.prepare(q.text).bind(...q.args)
  private took<R extends D1Result>(q: Sql, r: R): R { if (this.env.STAGE === 'local') this.cost.push([r.meta.rows_read, r.meta.rows_written, r.meta.duration, q.text]); return r }
  async all<T>(q: Sql): Promise<T[]> { return this.took(q, await this.at(q).all<T>()).results }
  async one<T>(q: Sql): Promise<T | null> { return (await this.all<T>(q))[0] ?? null }
  /** Rows changed. */
  async run(q: Sql): Promise<number> { return this.took(q, await this.at(q).run()).meta.changes }
  /** All or nothing, in this order: whatever belongs together goes through here. Answers with the rows changed by each. */
  async batch(qs: readonly Sql[]): Promise<number[]> { return qs.length ? (await this.env.DB.batch(qs.map(this.at))).map((r, i) => this.took(qs[i]!, r).meta.changes) : [] }
  /** After the answer is out. What fails there is logged. */
  later(p: Promise<unknown>): void { this.exec.waitUntil(p.catch((e) => console.error(JSON.stringify({ at: 'later', ...told(e) })))) }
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
