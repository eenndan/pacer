// A problem in somebody's own words, also from who has no account (SRV-98), and an objection of somebody shut out. What a host has to take in is held to here as far as code can: the place, the reason, whom to answer
// and that it is said in good faith; a number at once, and an answer once a person looked (reports.ts `tellReporters`). Whether that is enough is for somebody qualified (docs/OWNER-CHOICES.md).
import type { ReportKind } from '../../../../web/src/social/contracts'
import { plainText } from '../../../../web/src/social/outside'
import { checks, passed } from '../../check'
import type { CheckFirst } from '../../checked'
import { type Ctx, need, newId, no } from '../../ctx'
import { addressOf, limit } from '../../limit'
import { mailer } from '../../mail'
import { keyed } from '../../session'
import { sql } from '../../sql'
import type { Table } from '../table'
import { emailOf } from '../account/codes'
import { thing } from './reports'

const DAY = 864e5
const KINDS: Readonly<Record<string, ReportKind>> = { lap: 'lap', watch: 'lap', u: 'driver', club: 'club', challenge: 'challenge', analysis: 'analysis' }
/** What a link of ours leads to; null: nothing known, and it stands as it was written. */
export function leadsTo(where: string): { kind: ReportKind; id: string } | null {
  const m = /#\/([a-z]+)\/([^/?#\s]{1,200})/.exec(where), kind = m && Object.hasOwn(KINDS, m[1]!) ? KINDS[m[1]!]! : null
  try { return kind && { kind, id: decodeURIComponent(m![2]!) } } catch { return null }
}
const words = (v: unknown, most: number): string => { if (typeof v !== 'string' || v.length > 20_000) throw no('That could not be read.'); return plainText(v.trim()).slice(0, most).trim() }

export const notices: Table = {
  /** Where people can write to who runs this. */
  about: async (c: Ctx): Promise<{ contact: string | null }> => ({ contact: c.env.CONTACT_MAIL ?? null }),
  /** `where`: a link, or where it is in words. `why`: what is wrong. `mail` and `name` may be left out: then nobody can be answered. `true`: said in good faith. The number of the report. */
  tell: async (c: Ctx, draft: unknown, token?: unknown): Promise<{ ref: string } | CheckFirst> => {
    if (!draft || typeof draft !== 'object' || Array.isArray(draft) || !Object.keys(draft).every((k) => ['where', 'why', 'name', 'mail', 'true'].includes(k))) throw no('That could not be read.')
    const d = draft as Record<string, unknown>, where = words(d.where, 500), why = words(d.why, 3000), name = d.name === undefined ? '' : words(d.name, 100), mail = d.mail === undefined || d.mail === '' ? null : emailOf(d.mail)
    if (!where) throw no('Say where it is: a link is best.')
    if (why.length < 10) throw no('Say what is wrong with it, in a sentence or two.')
    if (d.true !== true) throw no('Tick that what you wrote is right as far as you know.')
    if (!c.me && checks(c.env) && !(token !== undefined && await passed(c, token))) return { check: true }
    await limit(c, 'notice', 5, 36e5, addressOf(c))
    await limit(c, 'notice-line', 10, DAY, addressOf(c))
    const at = leadsTo(where), found = at && await thing(c, at.kind, at.id).catch(() => null)
    const ref = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]!).join('')
    // Of somebody's own, or of what whoever writes may not see: it stands in their words alone.
    const is = found && found.by !== c.who ? { kind: at!.kind, id: found.id, was: found.was } : { kind: 'notice' as const, id: ref, was: { text: where } }
    // One a person for each thing, by the table's rule; said again it is the same report with the new words. Without an account each stands by itself.
    await c.run(sql`INSERT INTO reports (id, by_id, kind, about_id, reason, at, was, words, mail, name, ref) VALUES (${newId('rep')}, ${c.me?.id ?? null}, ${is.kind}, ${is.id}, 'Something else', ${c.now}, ${JSON.stringify(is.was)}, ${why}, ${mail}, ${name || null}, ${ref})
      ON CONFLICT (by_id, kind, about_id) DO UPDATE SET at = excluded.at, was = excluded.was, words = excluded.words, mail = excluded.mail, name = excluded.name, ref = excluded.ref, done_at = NULL, done_by = NULL, outcome = NULL, why = NULL, told_at = NULL`)
    // Nothing of what was written is in it: the address may be somebody else's.
    if (mail) c.later((async () => { await limit(c, 'notice-mail', 3, DAY, await keyed(c, mail)); await mailer(c).send({ to: mail, subject: `Your report ${ref}`, text: `Pacer has your report. Its number is ${ref}. A person looks at it and decides, no program, and then we write to this address.\n\nIf you reported nothing, somebody typed your address by mistake, and there is nothing to do.` }) })().catch(() => {}))
    return { ref }
  },
}
/** `account/object`: why it is wrong that this account is shut. Said again before it was answered, the later words count. */
export async function object(c: Ctx, said: unknown): Promise<void> {
  const who = need(c).id, text = words(said, 3000)
  if (!(await c.one(sql`SELECT 1 FROM users WHERE id = ${who} AND banned_at IS NOT NULL`))) throw no('Your account is open.')
  if (text.length < 10) throw no('Say why it is wrong, in a sentence or two.')
  await limit(c, 'object', 5, DAY, who)
  await c.run(sql`INSERT INTO objections (id, user_id, at, text) VALUES (${newId('ob')}, ${who}, ${c.now}, ${text}) ON CONFLICT (user_id) WHERE done_at IS NULL DO UPDATE SET text = excluded.text`)
}
