// What staff have before them beside the report itself (SRV-98, web/docs/walks/2026-12-29-one-who-keeps-order.md): how old an account is and what was decided about it before, who it is that reports, the same words under
// other laps, the same time by somebody else. Two of two who kept order decided without any of it: a copied lap stayed, and five friends of one looked like five people. Facts alone: nothing here decides, or puts one before another.
import type { Report, User } from '../../../../web/src/social/contracts'
import { USER, userOf, type UserRow } from '../../dress'
import type { Ctx } from '../../ctx'
import { list, sql, Sql } from '../../sql'
import type { Past, Reporters, StaffReport, Them } from '../../staff'

type Thing = { kind: Report['kind']; about_id: string; was: string; words?: string }
const DAY = 864e5, id = (r: Pick<Thing, 'was'>): string | null => (JSON.parse(r.was) as { who?: { id: string } }).who?.id ?? null, key = (r: Pick<Thing, 'kind' | 'about_id'>): string => `${r.kind}:${r.about_id}`
/** What stands of all that staff ever decided about these people: what was taken back is not in it. Of one thing all that was decided one after the other: with the last alone somebody hidden and then let be looked as if nothing had been. */
async function pastOf(c: Ctx, ids: readonly string[]): Promise<Map<string, Past>> {
  type Line = { who_id: string; at: number; did: string; kind: string; about_id: string; why: string | null }
  const rows = ids.length ? await c.all<Line>(sql`SELECT who_id, at, did, kind, about_id, why FROM (SELECT s.*, ROW_NUMBER() OVER (PARTITION BY who_id ORDER BY id DESC) AS n FROM staff_log s WHERE who_id IN ${list(ids)}) WHERE n <= 100 ORDER BY id`) : [], by = new Map<string, Line[]>()
  for (const r of rows) {
    const all = by.get(r.who_id) ?? [], of = (x: Line): boolean => x.kind === r.kind && x.about_id === r.about_id, last = (f: (x: Line) => boolean) => { const i = all.findLastIndex(f); if (i >= 0) all.splice(i, 1) }
    by.set(r.who_id, all)
    if (r.did === 'undo') last((x) => of(x) && (x.did === r.why || (r.why === 'done' && x.did === 'tell'))); else if (r.did === 'show') last((x) => of(x) && x.did === 'hide'); else if (r.did === 'unban') last((x) => x.did === 'ban'); else if (r.did !== 'stays') all.push(r)
  }
  return new Map([...by].map(([who, all]) => { const n = (did: string) => all.filter((r) => r.did === did).length, last = all.filter((r) => r.did === 'hide' || r.did === 'ban').at(-1); return [who, { hidden: n('hide'), shut: n('ban'), nothing: n('nothing'), told: n('tell'), ...(last ? { last: { at: last.at, ...(last.why ? { why: last.why } : {}) } } : {}) }] }))
}
/** Handles in what somebody wrote: with an @, or as no word is written; no address of a mail, no age and no kart class. */
const handlesIn = (words: string): string[] => [...new Set([...words.replace(/\S+@\S+\.\S+/g, ' ').matchAll(/(@?)\b([a-z0-9_]{2,20})\b/gi)].flatMap(([, at, h]) => (at || h!.includes('_') || (h!.length > 4 && /[a-z]/i.test(h!) && /\d/.test(h!)) ? [h!.toLowerCase()] : [])))].slice(0, 20)

export type Beside = Pick<StaffReport, 'them' | 'from' | 'same' | 'twin' | 'named'>
/** By `<kind>:<id>` of each. */
export async function beside(c: Ctx, rows: readonly Thing[]): Promise<Map<string, Beside>> {
  const whos = [...new Set(rows.flatMap((r) => id(r) ?? []))], laps = rows.filter((r) => r.kind === 'lap').map((r) => r.about_id), said = rows.filter((r) => r.kind === 'notice').map((r) => [key(r), handlesIn(`${(JSON.parse(r.was) as { text?: string }).text ?? ''} ${r.words ?? ''}`)] as const), asked = [...new Set(said.flatMap(([, h]) => h))]
  const [named, open, twins, words] = await Promise.all([
    asked.length ? c.all<UserRow & { created_at: number; shut: number; staff: number }>(sql`SELECT ${new Sql(USER, [])}, created_at, banned_at IS NOT NULL AND (leaves_at IS NULL OR staff_shut = 1) AS shut, staff FROM users WHERE handle IN ${list(asked)} AND (leaves_at IS NULL OR staff_shut = 1)`) : [],
    // Everything open about these people, and by whom: also what is on another page.
    whos.length ? c.all<{ who: string; of: string; by_id: string | null; at: number; reason: string; handle: string | null; made: number | null }>(sql`SELECT * FROM (SELECT r.was ->> '$.who.id' AS who, r.kind || ':' || r.about_id AS of, r.by_id, r.at, r.reason, u.handle, u.created_at AS made, ROW_NUMBER() OVER (PARTITION BY r.was ->> '$.who.id' ORDER BY r.at) AS nth FROM reports r LEFT JOIN users u ON u.id = r.by_id WHERE r.done_at IS NULL AND r.was ->> '$.who.id' IN ${list(whos)}) WHERE nth <= 200 ORDER BY at`) : [],
    laps.length ? c.all<{ of: string; id: string; handle: string; at: number; mine: number }>(sql`SELECT l.id AS of, o.id, u.handle, MIN(o.created_at) AS at, l.created_at AS mine FROM laps l JOIN laps o ON o.track_id = l.track_id AND o.vehicle_class = l.vehicle_class AND o.lap_time_s = l.lap_time_s AND o.author_id <> l.author_id AND o.created_at < l.created_at JOIN users u ON u.id = o.author_id AND u.banned_at IS NULL
      WHERE l.id IN ${list(laps)} AND l.visibility = 'public' AND o.visibility = 'public' AND o.gone_at IS NULL AND o.hidden_at IS NULL AND o.kept_by IS NULL AND o.demo = 0 GROUP BY l.id`) : [],
    whos.length && rows.some((r) => r.kind === 'comment') ? c.all<{ who: string; text: string; n: number }>(sql`SELECT k.author_id AS who, k.text, COUNT(*) AS n FROM comments k JOIN laps l ON l.id = k.lap_id AND l.visibility <> 'private' AND l.gone_at IS NULL WHERE k.author_id IN ${list(rows.flatMap((r) => (r.kind === 'comment' ? id(r) ?? [] : [])))} AND k.gone_at IS NULL AND k.hidden_at IS NULL AND k.created_at > ${c.now - 30 * DAY} GROUP BY k.author_id, k.text HAVING n > 1`) : []])
  const people = [...new Set([...whos, ...named.map((u) => u.id)])], [past, made] = await Promise.all([pastOf(c, people), whos.length ? c.all<{ id: string; at: number }>(sql`SELECT id, created_at AS at FROM users WHERE id IN ${list(whos)}`) : []]), since = new Map([...made.map((u) => [u.id, u.at] as const), ...named.map((u) => [u.id, u.created_at] as const)])
  const them = (who: string): Them | undefined => { const at = since.get(who); return at === undefined ? undefined : { since: at, open: new Set(open.filter((o) => o.who === who).map((o) => o.of)).size, ...(past.get(who) ?? { hidden: 0, shut: 0, nothing: 0, told: 0 }) } }
  // Three who report one person and are in one club: friends of one another, it may be, or those who saw it. That is said, and not what it means.
  const crowds = new Map(whos.map((who) => [who, [...new Set(open.flatMap((o) => (o.who === who && o.by_id ? [o.by_id] : [])))]] as const).filter(([, by]) => by.length > 2)), clubs = crowds.size ? await c.all<{ user_id: string; club_id: string; name: string }>(sql`SELECT m.user_id, m.club_id, k.name FROM club_members m JOIN clubs k ON k.id = m.club_id AND k.hidden_at IS NULL WHERE m.left_at IS NULL AND m.user_id IN ${list([...new Set([...crowds.values()].flat())])}`) : []
  const crowd = (who: string): Reporters['club'] => { const by = crowds.get(who); if (!by) return undefined; const n = new Map<string, { name: string; n: number }>(); for (const m of clubs) if (by.includes(m.user_id)) { const x = n.get(m.club_id) ?? { name: m.name, n: 0 }; x.n++; n.set(m.club_id, x) } const top = [...n.values()].sort((a, b) => b.n - a.n)[0]; return top && top.n > 2 ? { ...top, of: by.length } : undefined }
  // The same words by several people are one advertisement under several names: among all that is open, not on this page alone.
  const long = [...new Set(rows.flatMap((r) => { const t = (JSON.parse(r.was) as { text?: string }).text; return t && t.length > 15 && id(r) ? [t] : [] }))]
  const texts = new Map((long.length ? await c.all<{ text: string; n: number }>(sql`SELECT was ->> '$.text' AS text, COUNT(DISTINCT was ->> '$.who.id') AS n FROM reports WHERE done_at IS NULL AND was ->> '$.text' IN ${list(long)} GROUP BY 1`) : []).map((x) => [x.text, x.n]))
  return new Map(rows.map((r) => {
    const who = id(r), own = who === c.who, by = open.filter((o) => o.of === key(r)), text = (JSON.parse(r.was) as { text?: string }).text ?? '', times = r.kind === 'comment' ? words.find((w) => w.who === who && w.text === text)?.n ?? 0 : 0, more = Math.max(0, (texts.get(text) ?? 1) - 1), t = twins.find((x) => x.of === r.about_id), club = who ? crowd(who) : undefined
    return [key(r), {
      ...(who && them(who) ? { them: them(who)! } : {}),
      // Of what is said of oneself it is not told by whom.
      ...(by.length && !own ? { from: { by: by.flatMap((o) => (o.handle ? [{ handle: o.handle, since: o.made!, reason: o.reason }] : [])).slice(0, 5), ...(club ? { club } : {}) } } : {}),
      ...(times > 1 || more ? { same: { times: Math.max(times, 1), others: more } } : {}), ...(r.kind === 'lap' && t ? { twin: { id: t.id, handle: t.handle, before: t.mine - t.at } } : {}),
      ...(r.kind === 'notice' ? { named: (said.find(([k]) => k === key(r))?.[1] ?? []).flatMap((h) => { const u = named.find((x) => x.handle === h && !x.staff); return u ? [{ who: userOf(u) as User, ...(u.shut ? { shut: true as const } : {}), them: them(u.id)! }] : [] }).slice(0, 3) } : {}),
    }] as const
  }))
}
