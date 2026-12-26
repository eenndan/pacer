// The one way a mail leaves: on a developer's machine the last ones are kept, to be read on the screen; anywhere else through the host's binding (ready.ts sees to it that there is one).
import { SocialError } from '../../web/src/social/contracts'
import type { Ctx } from './ctx'
import { CRON, localAt } from './ready'
import { sql } from './sql'

export interface Mail { to: string; subject: string; text: string }
export interface Mailer { send(m: Mail): Promise<void> }

/** A developer's own machine: by the setting and by the address both. */
export const isLocal = (c: Ctx): boolean => localAt(c.env, c.req)

const outbox = (c: Ctx): Mailer => ({ send: async (m) => void (await c.batch([
  sql`INSERT INTO outbox (to_email, subject, text, at) VALUES (${m.to}, ${m.subject}, ${m.text}, ${c.now})`,
  sql`DELETE FROM outbox WHERE id <= (SELECT MAX(id) FROM outbox) - 200`,
])) })
export function mailer(c: Ctx): Mailer {
  if (isLocal(c) || (c.env.STAGE === 'local' && c.req.url === CRON)) return outbox(c)
  const { EMAIL, MAIL_FROM } = c.env, cannot = new SocialError('unavailable', "The mail can't be sent now. Try again in a while.")
  if (!EMAIL || !MAIL_FROM) throw cannot
  return { send: async (m) => {
    try { await EMAIL.send({ from: { name: 'Pacer', email: MAIL_FROM }, to: m.to, subject: m.subject, text: m.text }) } catch (e) {
      // Its code alone: the message may name the address.
      console.error(JSON.stringify({ at: 'mail', error: String((e as { code?: unknown }).code ?? 'unknown').slice(0, 60) }))
      throw cannot
    }
  } }
}
export const lastMails = (c: Ctx, to: string): Promise<(Mail & { at: number })[]> => c.all(sql`SELECT to_email AS "to", subject, text, at FROM outbox WHERE to_email = ${to} ORDER BY id DESC LIMIT 5`)
