// The one way a mail leaves. No sender is chosen: on a developer's machine the last mails are kept, to be read on the screen; anywhere else it says so.
import { SocialError } from '../../web/src/social/contracts'
import type { Ctx } from './ctx'
import { sql } from './sql'

export interface Mail { to: string; subject: string; text: string }
export interface Mailer { send(m: Mail): Promise<void> }

/** A developer's own machine: by the setting and by the address both. */
export const isLocal = (c: Ctx): boolean => c.env.STAGE === 'local' && /^(localhost|127\.0\.0\.1)$/.test(new URL(c.req.url).hostname)

const outbox = (c: Ctx): Mailer => ({ send: async (m) => void (await c.batch([
  sql`INSERT INTO outbox (to_email, subject, text, at) VALUES (${m.to}, ${m.subject}, ${m.text}, ${c.now})`,
  sql`DELETE FROM outbox WHERE id <= (SELECT MAX(id) FROM outbox) - 200`,
])) })
export function mailer(c: Ctx): Mailer {
  if (isLocal(c)) return outbox(c)
  throw new SocialError('unavailable', "Mail can't be sent yet.")
}
export const lastMails = (c: Ctx, to: string): Promise<(Mail & { at: number })[]> => c.all(sql`SELECT to_email AS "to", subject, text, at FROM outbox WHERE to_email = ${to} ORDER BY id DESC LIMIT 5`)
