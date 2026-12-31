// Me, privacy, sign-in, sessions, taking everything out, closing the account (SRV-2). A code by mail or a passkey signs in; a password there is none.
import { meanwhile } from '../../../web/src/social/meanwhile'
import type { SocialPart, Table } from './table'
import { REPORT_REASONS, COMMENTERS, DRIVER_NAME_MAX, HANDLE_RE, KART_MAX, MESSAGERS, SocialError, VEHICLE_CLASSES, VISIBILITIES, type Commenters, type Messagers, type Privacy, type ProfileDraft, type User, type Visibility } from '../../../web/src/social/contracts'
import { plainText } from '../../../web/src/social/outside'
import { lost, need, no, type Ctx } from '../ctx'
import { USER, userOf, type UserRow } from '../dress'
import { limit } from '../limit'
import { isLocal, lastMails, mailer } from '../mail'
import { RECENT, WithCookie, begin, browserOf, cookie, forgetOld, hashOf, know } from '../session'
import { ANALYSES, inSight, seesAnalysis, seesLap } from '../see'
import { and, sql, Sql } from '../sql'
import { knowsTrack } from '../tracks'
import { accountOf, emailOf, isOut, knownAt, outOf, sendCode, shutOut, useCode, whatOf } from './account/codes'
import { deviceOf } from './account/device'
import { close, comeBack, gone, leave, leftAgain, takeOut } from './account/leave'
import * as passkeys from './account/passkeys'
import { object } from './people/notices'
import { listed } from './talk/messages'
import { accepted, agree, anotherWording, keepAccepted, lacking, noTickets, refused } from './account/texts'
import { textsOf } from '../ready'

/** What somebody does, says, makes or keeps here, and whose it is: an account with any of it is not empty (`unmake`). Not here: what only looking leaves behind (a story seen, a set opened), what is told to one, and what the page
 *  keeps for itself. A new table with somebody's things in it is named here or in the walk that asks for it (scripts/try/account.mjs). */
const DONE: readonly (readonly [string, string])[] = [['ties', 'by_id'], ['marks', 'by_id'], ['laps', 'author_id'], ['laps', 'kept_by'], ['tracks', 'added_by'], ['comments', 'author_id'], ['reactions', 'by_id'], ['tried', 'user_id'], ['goals', 'user_id'],
  ['clubs', 'made_by'], ['club_members', 'user_id'], ['club_was', 'user_id'], ['club_things', 'by_id'], ['club_posts', 'by_id'], ['club_answers', 'user_id'], ['challenges', 'made_by'], ['races', 'by_id'], ['race_drivers', 'user_id'], ['race_hands', 'user_id'],
  ['days', 'made_by'], ['day_people', 'user_id'], ['day_people', 'asked_by'], ['day_words', 'by_id'], ['day_links', 'by_id'], ['analyses', 'author_id'], ['analysis_comments', 'author_id'], ['laid', 'by_id'], ['threads', 'by_id'], ['thread_people', 'user_id'], ['messages', 'by_id'],
  ['duels', 'from_id'], ['duels', 'to_id'], ['duel_words', 'by_id'], ['review_asks', 'by_id'], ['review_people', 'user_id'], ['reviews', 'by_id'], ['stories', 'by_id'], ['story_seen', 'vote IS NOT NULL AND user_id'], ['highlights', 'by_id'], ['collections', 'owner_id'], ['guesses', 'user_id'],
  ['reports', 'by_id'], ['objections', 'user_id'], ['passkeys', 'user_id']]

/** Names that would be taken for the app or its people, or mean something in it. */
const RESERVED = /^_*(pacer|admin|administrator|moderator|mod|staff|support|help|security|official|system|root|team|owner|api|media|about|settings|you|me|null|undefined|anonymous|deleted|everyone|here|all|driver_.*)_*$/
const only = (v: unknown, names: readonly string[]): Record<string, unknown> => {
  if (!v || typeof v !== 'object' || Array.isArray(v) || !Object.keys(v).every((k) => names.includes(k))) throw no('That could not be read.')
  return v as Record<string, unknown>
}
const words = (v: unknown, most: number): string => { if (typeof v !== 'string' || v.length > 2000) throw no('That could not be read.'); return plainText(v.trim().slice(0, most)) }

const PROFILE = { handle: 'the username', name: 'the name', bio: 'the bio', avatarSeed: 'the helmet', homeTrackId: 'the home track', vehicleClass: 'the class', kart: 'kart and engine' } as const
async function keepProfile(c: Ctx, draft: unknown): Promise<User> {
  const { id } = need(c), asked = only(draft, [...Object.keys(PROFILE), 'was']) as Partial<ProfileDraft>
  // Decided from what stands; where another device was quicker, it is decided anew.
  for (let n = 0; n < 5; n++) {
    const row = (await c.one<UserRow>(sql`SELECT ${new Sql(USER, [])} FROM users WHERE id = ${id}`))!, was = userOf(row), mine = meanwhile(asked, was as Partial<Record<keyof ProfileDraft, unknown>>, PROFILE) as Partial<ProfileDraft>
    // Of a form that says what it began with, what was left alone is not in it.
    const d: Partial<ProfileDraft> = asked.was ? { handle: was.handle, name: was.name, ...mine } : mine
    const handle = typeof d.handle === 'string' ? d.handle.trim().replace(/^@/, '').toLowerCase() : '', name = words(d.name, DRIVER_NAME_MAX)
    if (!HANDLE_RE.test(handle)) throw no('A username is 2 to 20 letters, digits or underscores.')
    if (!name) throw no('Give yourself a name to show.')
    const taken = new SocialError('taken', `@${handle} is taken.`)
    if (handle !== was.handle && RESERVED.test(handle)) throw taken
    const seed = d.avatarSeed === undefined ? was.avatarSeed : d.avatarSeed, home = d.homeTrackId === undefined ? was.homeTrackId : d.homeTrackId, cls = d.vehicleClass === undefined ? was.vehicleClass ?? null : d.vehicleClass
    if (!Number.isFinite(seed) || Math.abs(seed) > 2 ** 40 || (cls !== null && !VEHICLE_CLASSES.includes(cls)) || (home !== null && typeof home !== 'string')) throw no("That profile can't be kept.")
    if (home !== null && home !== was.homeTrackId && !(await knowsTrack(c, home))) throw new SocialError('not-found', "That track isn't here.")
    if (!n) await limit(c, 'profile', 60, 36e5)
    // Only what the draft names is written: two halves changed at once are both kept.
    if (await c.run(sql`UPDATE users SET handle = ${handle}, named_at = CASE WHEN name <> ${name} THEN ${c.now} ELSE named_at END, name = ${name}, fresh = 0
      ${d.bio === undefined ? sql`` : sql`, bio = ${words(d.bio, 160)}`} ${d.kart === undefined ? sql`` : sql`, kart = ${words(d.kart, KART_MAX) || null}`} ${d.avatarSeed === undefined ? sql`` : sql`, avatar_seed = ${Math.trunc(seed)}`}
      ${d.homeTrackId === undefined ? sql`` : sql`, home_track_id = ${home}`} ${d.vehicleClass === undefined ? sql`` : sql`, vehicle_class = ${cls}`}
      WHERE id = ${id} AND NOT EXISTS (SELECT 1 FROM users o WHERE o.handle = ${handle} AND o.id <> ${id})
        AND (handle, name, bio, kart, avatar_seed, home_track_id, vehicle_class) IS (${row.handle}, ${row.name}, ${row.bio}, ${row.kart}, ${row.avatar_seed}, ${row.home_track_id}, ${row.vehicle_class})`)) return userOf((await c.one<UserRow>(sql`SELECT ${new Sql(USER, [])} FROM users WHERE id = ${id}`))!)
    if (await c.one(sql`SELECT 1 FROM users WHERE handle = ${handle} AND id <> ${id}`)) throw taken
  }
  throw new SocialError('unavailable', 'Another device is changing the same profile. Try again.')
}

async function privacyOf(c: Ctx): Promise<Privacy> {
  const r = (await c.one<{ v: Visibility; c: Commenters; p: Commenters; m: Messagers }>(sql`SELECT visibility_first AS v, comments_for AS c, compare_for AS p, messages_for AS m FROM users WHERE id = ${need(c).id}`))!
  return { visibility: r.v, comments: r.c, compare: r.p, messages: r.m }
}

export const social = {
  me: async (c) => c.me?.user ?? null,
  updateMe: keepProfile,
  // Who asks is known by the code or the passkey; this only says how they are called.
  signIn: keepProfile,
  signOut: async (c) => {
    const t = them(c)
    if (t.session) await leaveLine(t, [t.session])
    return new WithCookie(null, cookie(c, '', 0)) as unknown as void
  },
  privacy: async (c) => (c.me ? privacyOf(c) : { visibility: 'public', comments: 'everyone' }),
  setPrivacy: async (c, change) => {
    need(c)
    const d = only(change, ['visibility', 'comments', 'compare', 'messages']) as Partial<Privacy>
    const bad = (v: unknown, all: readonly unknown[]) => v !== undefined && !all.includes(v)
    if (bad(d.visibility, VISIBILITIES) || bad(d.comments, COMMENTERS) || bad(d.compare, COMMENTERS) || bad(d.messages, MESSAGERS)) throw no("That can't be chosen here.")
    await c.run(sql`UPDATE users SET visibility_first = COALESCE(${d.visibility}, visibility_first), comments_for = COALESCE(${d.comments}, comments_for), compare_for = COALESCE(${d.compare}, compare_for), messages_for = COALESCE(${d.messages}, messages_for) WHERE id = ${c.who}`)
    return privacyOf(c)
  },
} satisfies SocialPart

/** Signs in; the session this browser had before ends with it. With a browser the account was never signed in with, its address is told (SRV-98). `fresh`: an account nobody has given a name yet. */
async function enter(c: Ctx, id: string, value: { fresh: boolean }, how?: { at: number; narrow?: boolean }): Promise<WithCookie> {
  const b = await know(c, id), set = await begin(c, id, { ...how, known: b.hash, instead: c.who === id ? c.session : null })
  // Who shows once more that it is them is there already.
  if (!b.had && !value.fresh && (c.shut ?? c).who !== id) c.later(tellNew(c, id))
  if (c.session) await leaveLine(c, [c.session])
  return new WithCookie(value, set, b.cookie)
}
/** No link in it: a mail that asks to follow one is what those who want in send. */
async function tellNew(c: Ctx, id: string): Promise<void> {
  const to = (await c.one<{ email: string | null }>(sql`SELECT email FROM users WHERE id = ${id}`))?.email
  if (to) await mailer(c).send({ to, subject: 'A new device signed in to Pacer', text: `${deviceOf(c)} signed in to your account on ${new Date(c.now).toISOString().slice(0, 16).replace('T', ' at ')} UTC.\n\nIf that was you, there is nothing to do. If not, open Settings in Pacer, "Signed in on", and sign that device out. Then look after your e-mail: whoever can read it can sign in.` })
}
/** Closed by its own person, who can have it back until then: not where staff has shut it as well. */
const leavesAt = async (c: Ctx, id: string): Promise<{ leaves: number } | null> => { const u = await c.one<{ at: number }>(sql`SELECT leaves_at AS at FROM users WHERE id = ${id} AND leaves_at IS NOT NULL AND staff_shut = 0`); return u && { leaves: u.at } }
/** What staff wrote as they shut it. Over a message, and before a reason had to be written (SRV-102), the reporter's own stood there: that is not said. */
const whyShut = async (c: Ctx, id: string): Promise<{ why?: string }> => {
  const r = await c.one<{ why: string | null; kind: string }>(sql`SELECT s.why, s.kind FROM staff_log s JOIN users u ON u.id = s.who_id WHERE s.who_id = ${id} AND s.did = 'ban' AND u.banned_at IS NOT NULL AND (u.leaves_at IS NULL OR u.staff_shut = 1) ORDER BY s.id DESC LIMIT 1`)
  return r?.why && !(r.kind === 'message' && (REPORT_REASONS as readonly string[]).includes(r.why)) ? { why: r.why } : {}
}
const freshOf = async (c: Ctx, id: string): Promise<{ fresh: boolean }> => ({ fresh: !!(await c.one<{ fresh: number }>(sql`SELECT fresh FROM users WHERE id = ${id}`))?.fresh })
/** Ends these sessions of the reader. Open lines are cut; a page that is still signed in comes back by itself. */
async function leaveLine(c: Ctx, ids: readonly string[]): Promise<void> {
  if (!ids.length || !c.me) return
  await c.batch(ids.map((id) => sql`DELETE FROM sessions WHERE id = ${id} AND user_id = ${c.who}`))
  await c.env.LIVE.get(c.env.LIVE.idFromName(c.who)).end()
}
/** Also somebody shut out by staff, or who refused the texts, where that is no matter. */
const them = (c: Ctx): Ctx => c.shut ?? c
/** For what a stranger at an open computer must not do: this session began not ten minutes ago. A code or a passkey begins a new one. */
const recent = async (c: Ctx): Promise<boolean> => !!(await c.one(sql`SELECT 1 FROM sessions WHERE id = ${c.session} AND made_at > ${c.now - RECENT}`))
async function proven(c: Ctx): Promise<void> { need(c); if (!(await recent(c))) throw new SocialError('forbidden', "Show that it's you first: a code or your passkey.") }
/** What a session is called outside: never what it is kept by. */
const shown = async (id: string): Promise<string> => (await hashOf(`shown|${id}`)).slice(0, 16)

/** `id`: a conversation's, a lap's, a driver's handle, a club's or a comparison's; `whom`: to whom, whose, where, or what it is called. */
export interface Done { what: 'message' | 'comment' | 'lap' | 'follow' | 'club' | 'analysis'; at: number; text: string; id: string; whom: string | null }

export const more = {
  account: {
    /** Who asks, and what this server is. `rules`: the terms, the privacy text and the least age, said before anybody gives an address (SRV-101). `local`: a developer may sign in by name. `fresh`: a new account that has no name yet. `proven`: it was shown just now who it is. `others`: so many other browsers are known, signed out ones too. `shut`: who asks is shut out by staff, or `refused` a new version of the texts, and may take everything out or close the account. `leaves`: who asks has closed it, and can have it back until then. `ended`: this browser was signed out from elsewhere. */
    state: async (c) => {
      const r = c.me && (await c.one<{ email: string | null; fresh: number; keys: number; others: number }>(sql`SELECT email, fresh, (SELECT COUNT(*) FROM passkeys WHERE user_id = users.id) AS keys, (SELECT COUNT(*) FROM known WHERE user_id = users.id AND hash IS NOT ${c.me && await browserOf(c)}) AS others FROM users WHERE id = ${c.who}`))
      const rules = textsOf(c.env)
      return { me: c.me?.user ?? null, staff: c.me?.staff ?? false, local: isLocal(c), ...(rules ? { rules: { terms: rules.terms, privacy: rules.privacy, age: rules.age } } : {}), ...(c.ended ? { ended: true } : {}), ...(c.shut ? { shut: c.shut.me!.user, ...((await c.one(sql`SELECT 1 FROM users WHERE id = ${c.shut.who} AND banned_at IS NULL`)) ? { refused: true } : (await leavesAt(c, c.shut.who)) ?? ((await c.one(sql`SELECT 1 FROM objections WHERE user_id = ${c.shut.who} AND done_at IS NULL`)) ? { objected: true } : {})), ...(await whyShut(c, c.shut.who)) } : {}), ...(c.me?.staff ? { waiting: (await c.one<{ n: number }>(sql`SELECT (SELECT COUNT(*) FROM (SELECT DISTINCT kind, about_id FROM reports WHERE done_at IS NULL)) + (SELECT COUNT(*) FROM objections WHERE done_at IS NULL) AS n`))!.n } : {}), ...(r ? { email: r.email, fresh: !!r.fresh, passkeys: r.keys, others: r.others, proven: await recent(c) } : {}) }
    },
    /** The answer goes along with the code. `what`: 'sign-in', or 'email' for a new address of the account that is signed in. It says nothing about the address. */
    sendCode: async (c, email: unknown, what?: unknown, token?: unknown) => { const w = whatOf(what); if (w === 'email') await proven(c); return sendCode(c, emailOf(email), w, token) },
    enterCode: async (c, email: unknown, code: unknown, what?: unknown, of?: unknown) => {
      const to = emailOf(email), w = whatOf(what)
      if (w === 'email') await proven(c)
      await useCode(c, to, code, w, of)
      // Where texts are to be accepted first, no account is made and nobody is signed in: `accept` does that.
      if (w === 'sign-in') {
        const id = await knownAt(c, to)
        // Before they read and accept anything for nothing. `accountOf` looks again.
        if (!id && (await c.one(sql`SELECT 1 WHERE ${isOut(c, await outOf(c, to))}`))) throw shutOut()
        const ask = await lacking(c, id, to)
        if (ask) return ask
        const u = await accountOf(c, to)
        return enter(c, u.id, { fresh: u.fresh })
      }
      const was = (await c.one<{ email: string | null }>(sql`SELECT email FROM users WHERE id = ${c.who}`))?.email
      const out = isOut(c, await outOf(c, to))
      // The address is proven to be theirs, so it may be said that it has an account.
      if (!(await c.run(sql`UPDATE users SET email = ${to} WHERE id = ${c.who} AND NOT ${out} AND NOT EXISTS (SELECT 1 FROM users o WHERE o.email = ${to} AND o.id <> ${c.who})`))) throw (await c.one(sql`SELECT 1 WHERE ${out}`)) ? shutOut() : new SocialError('taken', 'Another account has that address.')
      await c.run(noTickets(c))
      if (was && was !== to) c.later(mailer(c).send({ to: was, subject: 'Your Pacer address was changed', text: `Your account now has another e-mail address: this one no longer signs in. If that was not you, sign in with your passkey and, before anything else, change the e-mail back in Settings, Account. Only then choose "Lost a phone or computer?" there: it leaves in whoever reads the mail of the address that stands in the account.${c.env.CONTACT_MAIL ? ` Without a passkey write to ${c.env.CONTACT_MAIL} now, and keep this mail.` : ''}` }))
      return { fresh: false }
    },
    passkeyOptions: async (c) => { await proven(c); return passkeys.options(c) },
    addPasskey: async (c, response: unknown, name?: unknown) => { await proven(c); await passkeys.add(c, response, name); return passkeys.mine(c) },
    passkeyChallenge: async (c) => passkeys.challenge(c),
    enterPasskey: async (c, response: unknown) => { const id = await passkeys.enter(c, response); return (await lacking(c, id)) ?? enter(c, id, await freshOf(c, id)) },
    /** The rest of signing in, where `enterCode` or `enterPasskey` answered with texts: `version` and `age` as they were shown. */
    accept: async (c, ticket: unknown, version: unknown, age: unknown) => {
      const by = await accepted(c, ticket, version, age), id = by.id ?? (await accountOf(c, by.email)).id
      await keepAccepted(c, id)
      return enter(c, id, await freshOf(c, id), { at: by.at })
    },
    /** The wording there is, for who is signed in and accepted another; null: nothing to be asked. `agree` accepts it. */
    texts: async (c) => (anotherWording(c) ? textsOf(c.env) : null),
    agree: async (c, version: unknown, age: unknown) => { await agree(c, version, age); return null },
    /** Not accepted: signed in as somebody shut out is, for taking everything out or closing the account. */
    refuse: async (c, ticket: unknown) => { const by = await refused(c, ticket); return enter(c, by.id, { fresh: false }, { at: by.at, narrow: true }) },
    passkeys: async (c) => passkeys.mine(c),
    removePasskey: async (c, id: unknown) => { await proven(c); await passkeys.drop(c, id); await c.run(noTickets(c)); return passkeys.mine(c) },
    /** A device was lost: every other session ends, every browser is a stranger's again and no passkey opens it, in one go. A code to the address does. */
    lockOut: async (c) => {
      await proven(c)
      if (!(await c.one(sql`SELECT 1 FROM users WHERE id = ${c.who} AND email IS NOT NULL`))) throw no('Add an e-mail first: without it and a passkey nobody could get in.')
      await c.batch([sql`DELETE FROM passkeys WHERE user_id = ${c.who}`, sql`DELETE FROM sessions WHERE user_id = ${c.who} AND id <> ${c.session}`, sql`DELETE FROM known WHERE user_id = ${c.who} AND hash IS NOT ${await browserOf(c)}`, noTickets(c)])
      await c.env.LIVE.get(c.env.LIVE.idFromName(c.who)).end()
      return null
    },
    /** What was done in the reader's name in the last week, newest first (SRV-101): whoever's phone was taken knew of the one word somebody had answered. What they take back is in it no more. Of each kind the newest twenty; somebody who is out of sight is not named, and what lies on a lap that is, is left out. */
    lately: async (c) => {
      const me = need(c).id, since = c.now - 7 * 864e5, most = 20
      const rows = (await Promise.all([
        c.all<Done>(sql`SELECT 'message' AS what, m.at, m.text, t.id, COALESCE(CASE WHEN ${listed(c)} THEN t.name END, (SELECT GROUP_CONCAT(u.name, ', ') FROM thread_people o JOIN users u ON u.id = o.user_id WHERE o.thread_id = t.id AND o.user_id <> ${me} AND ${inSight(c, sql`u.id`)})) AS whom FROM thread_people p JOIN threads t ON t.id = p.thread_id JOIN messages m ON m.thread_id = t.id WHERE p.user_id = ${me} AND t.last_at > ${since} AND m.at > ${since} AND m.by_id = ${me} AND m.gone_at IS NULL ORDER BY m.at DESC LIMIT ${most}`),
        c.all<Done>(sql`SELECT 'comment' AS what, k.created_at AS at, k.text, k.lap_id AS id, CASE WHEN ${inSight(c, sql`u.id`)} THEN u.name END AS whom FROM comments k JOIN laps l ON l.id = k.lap_id JOIN users u ON u.id = l.author_id WHERE k.author_id = ${me} AND k.created_at > ${since} AND k.gone_at IS NULL AND ${seesLap(c)} ORDER BY k.created_at DESC LIMIT ${most}`),
        c.all<Done>(sql`SELECT 'lap' AS what, l.created_at AS at, l.caption AS text, l.id, t.name AS whom FROM laps l JOIN tracks t ON t.id = l.track_id WHERE l.author_id = ${me} AND l.created_at > ${since} AND l.gone_at IS NULL AND l.kept_by IS NULL ORDER BY l.created_at DESC LIMIT ${most}`),
        c.all<Done>(sql`SELECT 'follow' AS what, x.at, '' AS text, u.handle AS id, u.name AS whom FROM ties x JOIN users u ON u.id = x.to_id WHERE x.kind = 'follow' AND x.by_id = ${me} AND x.at > ${since} AND ${inSight(c, sql`u.id`)} ORDER BY x.at DESC LIMIT ${most}`),
        c.all<Done>(sql`SELECT 'club' AS what, m.joined_at AS at, '' AS text, k.id, k.name AS whom FROM club_members m JOIN clubs k ON k.id = m.club_id WHERE m.user_id = ${me} AND m.joined_at > ${since} AND m.left_at IS NULL ORDER BY m.joined_at DESC LIMIT ${most}`),
        c.all<Done>(sql`SELECT 'analysis' AS what, x.created_at AS at, x.text, x.id, x.title AS whom FROM ${ANALYSES} WHERE x.author_id = ${me} AND x.created_at > ${since} AND ${seesAnalysis(c)} ORDER BY x.created_at DESC LIMIT ${most}`),
      ])).flat()
      return rows.sort((a, b) => b.at - a.at)
    },
    sessions: async (c) => {
      const all = await c.all<{ id: string; made_at: number; used_at: number; device: string }>(sql`SELECT id, made_at, used_at, device FROM sessions WHERE user_id = ${need(c).id} AND ends_at > ${c.now} ORDER BY used_at DESC LIMIT 100`)
      return Promise.all(all.map(async (s) => ({ id: await shown(s.id), device: deviceOf(c, s.device), madeAt: s.made_at, usedAt: s.id === c.session ? c.now : s.used_at, ...(s.id === c.session ? { here: true } : {}) })))
    },
    /** `id` as `sessions` says it; 'others': all but this one. */
    endSession: async (c, id: unknown) => {
      need(c)
      const all = await c.all<{ id: string }>(sql`SELECT id FROM sessions WHERE user_id = ${c.who}`)
      if (id === 'others') { await c.batch([sql`DELETE FROM sessions WHERE user_id = ${c.who} AND id <> ${c.session}`, sql`DELETE FROM known WHERE user_id = ${c.who} AND hash IS NOT ${await browserOf(c)}`, noTickets(c)]); await c.env.LIVE.get(c.env.LIVE.idFromName(c.who)).end(); return null }
      for (const s of all) if (typeof id === 'string' && (await shown(s.id)) === id) {
        // A device one signs out from afar may be in other hands: it is a stranger's from then on.
        if (s.id !== c.session) await c.run(sql`DELETE FROM known WHERE user_id = ${c.who} AND hash = (SELECT known FROM sessions WHERE id = ${s.id}) AND hash IS NOT ${await browserOf(c)}`)
        await leaveLine(c, [s.id]); return s.id === c.session ? new WithCookie(null, cookie(c, '', 0)) : null
      }
      throw lost('That device')
    },
    /** All of somebody in one file: not for whoever sits down at an open computer (default applied 2026-12-26). */
    takeOut: async (c) => { const t = them(c); await proven(t); return takeOut(t) },
    /** Somebody shut out says why that is wrong; `staff/objections` has it. */
    object: async (c, said: unknown) => object(them(c), said),
    /** Out of everybody's sight at once, and deleted when the days are over that it answers with; of who is shut out or refused the texts, who has closed it already, and with `now`, deleted at once (null). */
    close: async (c, handle: unknown, now?: unknown) => {
      const t = them(c)
      await proven(t)
      const at = c.shut || now === true ? await close(t, handle).then(() => null) : await leave(t, handle)
      return new WithCookie(at, cookie(c, '', 0))
    },
    /** The address was another than they thought: an account of today that has no name, and nothing in it, goes at once, and by this alone. Any other is only signed out of: what is in an account goes by `close`, with its days to have it back. */
    unmake: async (c) => {
      need(c)
      const empty = and(...DONE.map(([table, by]) => new Sql(`NOT EXISTS (SELECT 1 FROM ${table} WHERE ${by} = users.id)`, [])))
      if (!(await c.run(sql`DELETE FROM users WHERE id = ${c.who} AND fresh = 1 AND created_at > ${c.now - 864e5} AND ${empty}`)) && c.session) await leaveLine(c, [c.session])
      return new WithCookie(null, cookie(c, '', 0))
    },
    /** Who closed it and is signed in again has it all back, and is signed in. Where the texts are others by now they are to be accepted first, as with any signing in. */
    comeBack: async (c) => {
      const t = them(c)
      await proven(t)
      await comeBack(t)
      const ask = await lacking(c, t.who)
      if (ask) await leaveLine(t, [t.session!])
      return ask ?? { fresh: false }
    },
    /** For trying things out: signs in as anybody there is, or as a new one. On this machine alone, by the setting and by the address both. */
    local: async (c, handle: unknown) => {
      if (!isLocal(c) || typeof handle !== 'string' || !/^[a-z0-9_]{2,20}$/.test(handle)) throw lost('That')
      await c.run(sql`INSERT INTO users (id, handle, name, avatar_seed, created_at) VALUES (${`u-${crypto.randomUUID()}`}, ${handle}, ${handle}, ${c.now % 360}, ${c.now}) ON CONFLICT (handle) DO NOTHING`)
      const u = (await c.one<{ id: string }>(sql`SELECT id FROM users WHERE handle = ${handle}`))!
      return new WithCookie(null, await begin(c, u.id))
    },
    /** The mails to an address that were not sent: on this machine alone, as `local`. */
    outbox: async (c, email: unknown) => { if (!isLocal(c)) throw lost('That'); return lastMails(c, emailOf(email)) },
  },
} satisfies Record<string, Table>

/** What falls due with time (cron.ts). */
export const due: ((c: Ctx) => Promise<unknown>)[] = [leftAgain, gone, (c) => c.batch([sql`DELETE FROM outbox WHERE at < ${c.now - 864e5}`, sql`DELETE FROM shut_out WHERE ends_at <= ${c.now}`, forgetOld(c)])]
