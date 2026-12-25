// Me, privacy, sign-in, sessions, taking everything out, closing the account.
import type { SocialPart, Table } from './table'
import { lost, type Ctx } from '../ctx'
import { WithCookie, begin } from '../session'
import { sql } from '../sql'

export const social = {
  me: async (c) => c.me?.user ?? null,
} satisfies SocialPart

export const more = {
  account: {
    /** Who asks, and what this server is. `local`: a developer may sign in by name. */
    state: async (c) => ({ me: c.me?.user ?? null, staff: c.me?.staff ?? false, local: isLocal(c) }),
    /** For trying things out: signs in as anybody there is, or as a new one. On this machine alone, by the setting and by the address both. */
    local: async (c, handle: unknown) => {
      if (!isLocal(c) || typeof handle !== 'string' || !/^[a-z0-9_]{2,20}$/.test(handle)) throw lost('That')
      await c.run(sql`INSERT INTO users (id, handle, name, avatar_seed, created_at) VALUES (${`u-${crypto.randomUUID()}`}, ${handle}, ${handle}, ${c.now % 360}, ${c.now}) ON CONFLICT (handle) DO NOTHING`)
      const u = (await c.one<{ id: string }>(sql`SELECT id FROM users WHERE handle = ${handle}`))!
      return new WithCookie(null, await begin(c, u.id))
    },
  },
} satisfies Record<string, Table>
const isLocal = (c: Ctx): boolean => c.env.STAGE === 'local' && /^(localhost|127\.0\.0\.1)$/.test(new URL(c.req.url).hostname)

/** What falls due with time (cron.ts). */
export const due: ((c: Ctx) => Promise<unknown>)[] = []
