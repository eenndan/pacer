// How the server is, for staff at 3 in the morning (#/staff?health): counts and times out of our own tables, nothing sent anywhere, nobody named.
import type { Ctx } from './ctx'
import { filmRules } from './domains/laps/films'
import { forStrangers } from './ready'
import { sql, type Sql } from './sql'
import type { Health, Swept } from './staff'

const HOUR = 36e5, DAY = 864e5
/** The most a D1 database holds; it cannot be raised (docs/DEPLOY.md, section 4). */
const DB_MOST = 10e9

export const wrote = (k: string, v: unknown, at: number): Sql => sql`INSERT INTO upkeep (k, v, at) VALUES (${k}, ${JSON.stringify(v)}, ${at}) ON CONFLICT (k) DO UPDATE SET v = excluded.v, at = excluded.at`
export async function readOf<T>(c: Ctx, k: string): Promise<{ v: T; at: number } | null> { const r = await c.one<{ v: string; at: number }>(sql`SELECT v, at FROM upkeep WHERE k = ${k}`); return r && { v: JSON.parse(r.v) as T, at: r.at } }

/** What is kept, counted once a day by the cron: that reads every file's row, 4.4 million after a year with 20,000 drivers (SRV-99), which a page must not. */
export async function storage(c: Ctx): Promise<void> {
  if (((await readOf(c, 'storage'))?.at ?? 0) > c.now - DAY) return
  const files = await c.all(sql`SELECT type, COUNT(*) AS n, SUM(size) AS bytes FROM blobs GROUP BY type ORDER BY bytes DESC`), n = await c.one<{ laps: number; drivers: number }>(sql`SELECT (SELECT COUNT(*) FROM laps) AS laps, (SELECT COUNT(*) FROM users) AS drivers`)
  await c.run(wrote('storage', { files, ...n }, c.now))
}

export async function health(c: Ctx): Promise<Health> {
  const day = Math.floor((c.now - DAY) / HOUR), near = Math.floor(c.now / HOUR) - 1
  const kept = new Map((await c.all<{ k: string; v: string; at: number }>(sql`SELECT k, v, at FROM upkeep`)).map((r) => [r.k, { ...JSON.parse(r.v) as Record<string, unknown>, at: r.at }]))
  const [counts, making, going, size, told] = await Promise.all([
    c.all<{ kind: string; what: string; n: number; near: number; worst: number; last: number }>(sql`SELECT kind, what, SUM(n) AS n, SUM(CASE WHEN hour >= ${near} THEN n ELSE 0 END) AS near, MAX(worst) AS worst, MAX(last_at) AS last FROM health WHERE hour > ${day} GROUP BY kind, what ORDER BY n DESC, what LIMIT 100`),
    c.one<{ n: number; at: number | null }>(sql`SELECT COUNT(*) AS n, MIN(media_at) AS at FROM laps WHERE media_state = 'preparing'`),
    // One let go of has the time 0 (media.ts `unused`); one that came and was never named, its own.
    c.one<{ n: number; at: number | null }>(sql`SELECT COUNT(*) AS n, MIN(NULLIF(at, 0)) AS at FROM blobs WHERE used_by IS NULL`),
    c.env.DB.prepare('SELECT 1').all().then((r) => r.meta.size_after),
    c.one<{ n: number }>(sql`SELECT COUNT(*) AS n FROM films WHERE told IS NOT NULL`),
  ])
  const h: Omit<Health, 'says'> = {
    at: c.now, cron: kept.get('cron') as unknown as Health['cron'] ?? null, backup: kept.get('backup')?.at ?? null, restored: kept.get('restored') as unknown as Health['restored'] ?? null,
    errors: counts.filter((x) => x.kind === 'error').map(({ what, n, near: hour, last }) => { const [kind = '', at = ''] = what.split(' | '); return { kind, what: at, n, hour, last } }),
    slow: counts.filter((x) => x.kind === 'slow').map(({ what, n, near: hour, worst, last }) => ({ what, n, hour, worst, last })),
    storage: kept.get('storage') as unknown as Health['storage'] ?? null, database: { bytes: size, most: DB_MOST },
    films: { making: making!.n, oldest: making!.at, going: going!.n, goingSince: going!.at, ...filmRules(c.env), told: told!.n }, sweep: kept.get('sweep') as unknown as Swept ?? null,
  }
  const wait = await c.one<{ n: number; at: number | null }>(sql`SELECT COUNT(*) AS n, MIN(at) AS at FROM (SELECT MAX(at) AS at FROM reports WHERE done_at IS NULL GROUP BY kind, about_id UNION ALL SELECT at FROM objections WHERE done_at IS NULL)`), waits = wait!.n ? [{ bad: wait!.at! < c.now - DAY, line: `${some(wait!.n, 'report')} ${wait!.n === 1 ? 'waits' : 'wait'} for a decision`, since: wait!.at! }] : []
  const lacks = c.env.STAGE === 'local' ? [] : forStrangers(c.env)
  return { ...h, says: [...waits.filter((w) => w.bad), ...verdict(h), ...waits.filter((w) => !w.bad), ...lacks.map((x) => ({ bad: false, line: `Not for strangers yet: there is no ${x}` }))] }
}

const some = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`
/** What is wrong, in words that say what to do about it. */
export function verdict(h: Omit<Health, 'says'>): Health['says'] {
  const out: Health['says'] = [], say = (bad: boolean, line: string, since?: number): void => void out.push({ bad, line, ...(since ? { since } : {}) })
  const now = h.errors.reduce((n, e) => n + e.hour, 0), all = h.errors.reduce((n, e) => n + e.n, 0), slow = h.slow.reduce((n, e) => n + e.hour, 0), first = h.errors.find((e) => e.hour)
  if (first) say(true, `${some(now, 'error')} within two hours, ${now > 1 ? 'most of them ' : ''}in ${first.what} (${first.kind})`)
  if (!h.cron) say(true, 'The clean-up has never run: nothing is deleted and nothing falls due')
  else if (h.cron.at < h.at - HOUR) say(true, 'The clean-up has stopped. Look at the cron trigger; what it does waits until then', h.cron.at)
  if (h.cron?.failed.length) say(true, `The clean-up ran, but not all of it: ${h.cron.failed.join(', ')}`)
  if (h.database.bytes > 0.8 * h.database.most) say(true, `The database is ${Math.round((100 * h.database.bytes) / h.database.most)}% full, and cannot be made larger`)
  if (h.backup === null) say(true, 'There is no backup')
  else if (h.backup < h.at - 26 * HOUR) say(true, 'No backup for more than a day', h.backup)
  if (h.sweep?.held) say(true, `${some(h.sweep.held, 'file')} do not go with the rows there are, so none was touched: is it the right bucket for this database?`)
  if (h.sweep?.lost) say(true, `${some(h.sweep.lost, 'file')} had gone missing. Their laps say so to who shared them`)
  if (h.films.goingSince && h.films.goingSince < h.at - 3 * HOUR) say(true, 'Files that belong to nothing are not being deleted', h.films.goingSince)
  if (all > now) say(false, `${some(all - now, 'error')} earlier today`)
  if (slow > 20) say(false, `${some(slow, 'question')} took more than a second, within two hours`)
  return out.sort((a, b) => +b.bad - +a.bad)
}
