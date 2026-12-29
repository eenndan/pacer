// Every quarter of an hour: what is over is taken away, and what falls due is told. Each step alone: one that fails holds up no other.
import { UNDO_S } from '../../web/src/social/contracts'
import { Ctx, type Env } from './ctx'
import { due } from './domains'
import { toldNow } from './hears'
import { tell } from './live'
import { call, storage, wrote } from './health'
import { CRON } from './ready'
import { list, sql } from './sql'
import { sweep } from './sweep'

export async function clean(env: Env, exec: Pick<ExecutionContext, 'waitUntil'>): Promise<void> {
  const c = new Ctx(env, null, new Request(CRON), exec), at = c.now
  const steps: [string, () => Promise<unknown>][] = [
    ['short lived', () => c.batch([sql`DELETE FROM sessions WHERE ends_at < ${at}`, sql`DELETE FROM codes WHERE ends_at < ${at - 864e5}`, sql`DELETE FROM limits WHERE ends_at < ${at}`, sql`DELETE FROM news WHERE at < ${at - 180 * 864e5}`, sql`DELETE FROM rung WHERE at < ${at - 864e5}`, sql`DELETE FROM health WHERE hour < ${at / 36e5 - 14 * 24}`])],
    ['deleted', () => c.batch([sql`DELETE FROM comments WHERE gone_at < ${at - UNDO_S * 1000}`, sql`DELETE FROM reviews WHERE gone_at < ${at - 3e5}`, sql`DELETE FROM review_asks WHERE offered = 1 AND at < ${at - 3e5} AND NOT EXISTS (SELECT 1 FROM reviews v WHERE v.ask_id = review_asks.id)`])],
    ['files', async () => {
      // One without a type is still on its way (media.ts `takeBlob`), or broke off.
      // A thousand are what one deletion takes. Six times at most, so that a day's end is not one round's work: 576,000 a day, where one account may send 4,000 (limit.ts).
      for (let n = 0; n < 6; n++) {
        const dead = await c.all<{ key: string }>(sql`SELECT key FROM blobs WHERE used_by IS NULL AND at < ${at - 36e5} AND (type <> '' OR at < ${at - 9e6}) LIMIT 1000`)
        if (dead.length) await env.MEDIA.delete(dead.map((d) => d.key))
        if (dead.length) await c.run(sql`DELETE FROM blobs WHERE used_by IS NULL AND key IN ${list(dead.map((d) => d.key))}`)
        if (dead.length < 1000) return
      }
    }],
    ...due.map((f, i): [string, () => Promise<unknown>] => [f.name || `due ${i}`, () => f(c)]),
    ['storage', () => storage(c)],
    ['sweep', () => sweep(c)],
  ]
  const failed: string[] = []
  for (const [name, f] of steps) try { await f() } catch (e) { failed.push(name); c.failed('cron', e, { step: name }) }
  // Where even this has no room the call is still tried.
  await c.run(wrote('cron', { ms: Date.now() - at, failed }, at)).catch((e: unknown) => c.failed('cron', e, { step: 'said' }))
  await call(c).catch((e: unknown) => c.failed('cron', e, { step: 'call' }))
  // On a developer's machine alone, as with a question's (index.ts): what the dearest of it read, for `scripts/cost.mjs --sweep`.
  if (c.cost.length) await c.run(wrote('cost', { read: c.cost.reduce((n, x) => n + x[0], 0), dear: [...c.cost].sort((a, b) => b[0] - a[0]).slice(0, 12).map(([r, w, ms, t]) => [r, w, ms, t.replace(/\s+/g, ' ').slice(0, 160)]) }, at))
  if (c.told.size) tell(c, await toldNow(c), { names: ['activity'] })
}
