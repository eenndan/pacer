// Stands in for src/community/reader.ts in the online build: who reads, whom they know, and laps, asked of the server. It answers only what the reader may
// see, so nothing is decided here; `Reader` stays a thing one looks into without waiting, over a circle that has an end: one's own laps and files, some new ones,
// the people one follows, is followed by, or muted. A page that looks for others says for which (`Scope`), and what has come once is known from then on.
// It is in every page, so it comes in parts (SRV-85): the little that is always asked for, and the rest where it is looked into and only when it is another than what is here.
import type { Commenters, LapPost, Messagers, Privacy, Track, User, Visibility } from '../src/social/contracts'
import { SocialError } from '../src/social/contracts'
import type * as page from '../src/community/reader'
import type { Reader, Scope, Seen, Self as Slim } from '../src/community/reader'
import { onKept } from '../src/community/store'
import { onGone, spared } from '../src/social/gone'
import { line } from './live'
import { fromHere, reached } from './offline'
import { keep, last, onWho, turn } from './seen'
import { NoAnswer, ask, onAsked } from './wire'

export type { Reader, Scope, Seen }

/** What most laps have alike is left out of the hundreds that come (server/src/domains/circle.ts). */
const USUAL = { likeCount: 0, commentCount: 0, caption: '', visibility: 'public', likedByMe: false } satisfies Partial<LapPost>
type Bare = Omit<LapPost, 'author' | 'track' | keyof typeof USUAL> & Partial<Pick<LapPost, keyof typeof USUAL>> & { author: string; track: string }
interface Found { people: User[]; tracks: Omit<Track, 'outline'>[]; posts: (Bare | Omit<Bare, 'author' | 'mine'>)[] }
/** What the server sends of the reader besides the little that is always there; each with its mark. */
interface Parts { ties: { follows: string[]; followers: string[] }; people: User[]; own: Found; fresh: Found }
type Part = keyof Parts
interface Self { me: User | null; privacy: Privacy | null; muted: string[]; blocked: string[] }
type Said = Self & { [K in Part]?: { v: string; is?: Parts[K] } }
const KNOWN = 'more/circle/known', PARTS = ['ties', 'people', 'own', 'fresh'] as const satisfies readonly Part[], OWN = 500

/** An answer stands this long if nothing says before that something changed: while the server can say so, and while it cannot. */
const TOLD_MS = 5 * 6e4, STANDS_MS = 20_000, MOST = 400, AT_ONCE = 100
const people = new Map<string, User>(), tracks = new Map<string, Omit<Track, 'outline'>>(), outlines = new Map<string, Promise<Track['outline']>>(), facts = new Map<string, LapPost>()
type Got = Self & Partial<Parts>
/** The question each part was last asked in. */
const stands = new Map<Part | 'self', { at: number; line: number; is: Promise<Got> }>()
/** Each part as it last came, with its mark: only one that is another now is sent again, over a reload too (seen.ts). */
let had: { [K in Part]?: { v: string; is: Parts[K] } } = {}, had1: Promise<void> | null = null
const scopes = new Map<string, { at: number; is: Promise<LapPost[]> }>(), whole = new Map<string, { at: number; is: Promise<LapPost | undefined> }>()
const old = (x: { at: number } | null | undefined): boolean => !x || Date.now() - x.at > STANDS_MS
// Others' new laps are told to nobody.
const over = (p: Part | 'self'): boolean => { const x = stands.get(p); return !x || Date.now() - x.at > (p !== 'fresh' && x.line && x.line === line() ? TOLD_MS : STANDS_MS) }
const trim = (m: Map<unknown, unknown>, most: number): void => { for (const k of m.keys()) { if (m.size <= most) break; m.delete(k) } }

/** Forgets the answers. `all`: another person reads, or fewer may be seen: also who and what was ever met. */
export function anew(all = false): void {
  stands.clear()
  scopes.clear()
  whole.clear()
  if (all) { people.clear(); tracks.clear(); outlines.clear(); facts.clear(); laid = new Map() }
}
// Without the laps that are gone a part is no longer what its mark says.
onGone((gone) => { for (const p of PARTS) { const h = had[p], is = h && spared(h.is, gone); if (is !== h?.is) had = { ...had, [p]: { v: '', is } } } anew(true) })
onWho(() => { had = {}; had1 = Promise.resolve(); anew(true) })
onKept((names) => { if (names.some((n) => /^(people|laps|circle|privacy|reader)$/.test(n))) anew() })
onAsked((path) => { if (/^social\/(signIn|signOut|block|mute)$|^more\/account\/(?!state)/.test(path)) anew(true); else if (/^social\/(updateMe|setPrivacy|follow|share|setMedia|editPost|setVisibility|importPost|remove|removeAll|like|save|comment|deleteComment|restoreComment|renameTrack|unweigh|setGoal|dropGoal)$/.test(path)) anew() })

function met(f: Found, me?: User | null): LapPost[] {
  for (const u of f.people) people.set(u.id, u)
  for (const t of f.tracks) tracks.set(t.id, t)
  // Of the reader's own laps nobody says whose they are. How many liked a lap is not told either: what is shown comes from `lapsOf`.
  return f.posts.flatMap((p) => { const author = 'author' in p ? people.get(p.author) : me, t = tracks.get(p.track); if (!author || !t) return []; const { id, name, country, lengthM } = t, post = { ...USUAL, ...('author' in p ? {} : { mine: true }), ...p, author, track: { id, name, country, lengthM } } as LapPost; facts.set(p.id, post); return [post] })
}
/** The same once for each answer, until all is forgotten. */
let laid = new Map<Found, { me?: User | null; posts: LapPost[] }>()
function of(f: Found, me?: User | null): LapPost[] {
  let x = laid.get(f)
  if (!x || x.me !== me) { laid.set(f, (x = { me, posts: met(f, me) })); trim(laid, 4) }
  return x.posts
}
/** What is here from before. */
const before = (): Promise<void> => (had1 ??= Promise.all(PARTS.map(async (p) => { const then = turn(), x = await last(KNOWN, p); if (x && !had[p] && turn() === then) had = { ...had, [p]: x.v } })).then(() => {}))
async function look(parts: readonly Part[]): Promise<Got> {
  await before()
  const was = had
  try {
    const said = await ask<Said>(KNOWN, [Object.fromEntries(parts.map((p) => [p, was[p]?.v ?? '']))]), { me, privacy, muted, blocked } = said, got: Got = { me, privacy, muted, blocked }, by = me?.id ?? ''   // of whoever it was answered for, not of who reads by now
    void keep(KNOWN, 'self', got, by)
    for (const p of parts) {
      const { v, is = was[p]?.is } = said[p]!
      had = { ...had, [p]: { v, is } }
      Object.assign(got, { [p]: is })
      // Also what did not change, now and then: what is not looked at for a week goes.
      if (said[p]!.is !== undefined || !aired.has(p)) { aired.add(p); void keep(KNOWN, p, { v, is }, by) }
    }
    return got
  } catch (e) {
    const self = e instanceof NoAnswer ? await last(KNOWN, 'self') : null
    if (!self || !parts.every((p) => was[p])) throw e
    reached(false)
    fromHere()
    return { ...self.v as Self, ...Object.fromEntries(parts.map((p) => [p, was[p]!.is])) }
  }
}
const aired = new Set<Part>()
/** What is asked for in one moment is one question. */
let next: { parts: Set<Part>; is: Promise<Got> } | null = null
async function known(parts: readonly Part[]): Promise<Got> {
  const due = parts.filter(over)
  if (due.length || over('self')) {
    if (!next) { const p = new Set<Part>(); next = { parts: p, is: new Promise((ok) => setTimeout(() => { next = null; ok(look([...p])) })) } }
    const x = { at: Date.now(), line: line(), is: next.is }
    for (const p of due) next.parts.add(p)
    for (const p of ['self', ...due] as const) { stands.set(p, x); x.is.catch(() => { if (stands.get(p) === x) stands.delete(p) }) }
  }
  const all = await Promise.all((['self', ...parts] as const).map((p) => stands.get(p)!.is)), { me, privacy, muted, blocked } = all[0]!
  return { me, privacy, muted, blocked, ...Object.fromEntries(parts.map((p, i) => [p, all[i + 1]![p]])) }
}
function scoped(about: Scope): Promise<LapPost[]> {
  const { all: _, ...asked } = about, key = JSON.stringify(asked), had = scopes.get(key)
  if (had && !old(had)) return had.is
  const is = ask<Found>('more/circle/lapsAt', [asked]).then((f) => met(f))
  scopes.set(key, { at: Date.now(), is })
  is.catch(() => { if (scopes.get(key)?.is === is) scopes.delete(key) })
  trim(scopes, 30)
  return is
}
const newer = (a: LapPost, b: LapPost): number => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1)

export function outlineOf(id: string): Promise<Track['outline']> {
  let is = outlines.get(id)
  if (!is) { outlines.set(id, (is = ask<Track['outline']>('more/circle/outline', [id]))); is.catch(() => outlines.delete(id)) }
  return is
}
async function made(parts: readonly Part[], about?: Scope): Promise<Reader> {
  // Of a driver alone it is first seen whether that is the reader, whose laps are here.
  const one = !!about?.handle && Object.keys(about).length === 1, soon = about && !one ? scoped(about) : null
  soon?.catch(() => {})
  const c = await known(parts), id = c.me?.id ?? 'nobody'
  if (c.me) people.set(id, c.me)
  for (const u of c.people ?? []) people.set(u.id, u)
  const own = c.own ? of(c.own, c.me) : [], fresh = c.fresh ? of(c.fresh) : [], more = about ? await (soon ?? (c.me?.handle === about.handle && own.length < OWN ? [] : scoped(about))) : []
  const lots = [own, fresh, more].filter((l) => l.length), posts = lots.length > 1 ? [...new Map(lots.flat().map((p) => [p.id, p])).values()].sort(newer) : lots[0] ?? [], here = new Map(posts.map((p) => [p.id, p]))
  const follows = c.ties && new Set(c.ties.follows), followers = new Set(c.ties?.followers), muted = new Set(c.muted), blocked = new Set(c.blocked)
  const all = [...new Map([...(c.me ? [c.me] : []), ...(c.people ?? []), ...posts.map((p) => p.author), ...(about?.handle ? [...people.values()].filter((u) => u.handle === about.handle) : [])].map((u) => [u.id, u])).values()]
  return {
    me: c.me, id, posts, people: all, privacy: c.privacy ?? { visibility: 'public', comments: 'everyone' },
    person: (x) => people.get(x), byHandle: (h) => all.find((u) => u.handle === h) ?? [...people.values()].find((u) => u.handle === h),
    // To the pages: somebody who is reached here, and not by a file.
    sample: (x) => x !== id && !x.startsWith('f:'),
    lap: (x) => here.get(x) ?? facts.get(x), track: (x) => tracks.get(x),
    // Whoever did not ask for it would be told "no" of everybody.
    follows: (who, whom) => { if (!follows) throw new Error('Whom the reader follows was not asked for: withTies() or reader()'); return who === id ? follows.has(whom) : whom === id && followers.has(who) },
    blocked: (x) => blocked.has(x), muted: (x) => muted.has(x),
  }
}
export const reader: typeof page.reader = (about?: Scope) => made(about && !about.all ? ['own'] : PARTS, about)
export const whoReads: typeof page.whoReads = () => made([])
export const withTies: typeof page.withTies = () => made(['ties'])
export const withCircle: typeof page.withCircle = () => made(['ties', 'people'])
export const withOwn: typeof page.withOwn = () => made(['own'])
export const withLaps: typeof page.withLaps = () => made(['own', 'fresh'])

/** What came was fit to be seen; here only the muted are left out of lists. */
export const visible = (r: Slim, x: Seen, where: 'list' | 'page' = 'list'): boolean => ![x.by, ...(x.with ?? [])].some((id) => id !== r.id && r.blocked(id)) && !(where === 'list' && x.by !== r.id && r.muted(x.by))
/** As src/community/reader.ts has them. */
export const widest = (laps: readonly LapPost[]): Visibility => (laps.some((p) => p.visibility === 'private' || p.source) ? 'private' : laps.some((p) => p.visibility === 'followers') ? 'followers' : 'public')
export function mayReach(r: Slim & Pick<Reader, 'follows'>, whom: string, rule: Commenters | Messagers = 'everyone'): boolean {
  return whom === r.id || (!r.blocked(whom) && (rule === 'everyone' || (rule === 'followers' && r.follows(r.id, whom)) || ((rule === 'following' || rule === 'only') && r.follows(whom, r.id))))
}
export function signedIn(r: Slim): User { if (!r.me) throw new SocialError('signed-out', 'Sign in first.'); return r.me }
export const lost = (what = 'That'): SocialError => new SocialError('not-found', `${what} isn't here any more.`)

// ---- laps by id: those asked for in one moment are one question ----------------------------------------------------

let waiting: Map<string, (p: LapPost | undefined) => void> | null = null
const failing: ((e: unknown) => void)[] = []
function one(id: string): Promise<LapPost | undefined> {
  const had = whole.get(id)
  if (had && !old(had)) return had.is
  if (!waiting) { waiting = new Map(); setTimeout(send) }
  const is = new Promise<LapPost | undefined>((ok, no) => { waiting!.set(id, ok); failing.push(no) }), mine = { at: Date.now(), is }
  whole.delete(id)
  whole.set(id, mine)
  is.catch(() => { if (whole.get(id) === mine) whole.delete(id) })
  trim(whole, MOST)
  return is
}
function send(): void {
  const all = [...waiting!], fail = failing.splice(0)
  waiting = null
  for (let i = 0; i < all.length; i += AT_ONCE) {
    const some = all.slice(i, i + AT_ONCE), no = fail.slice(i, i + AT_ONCE)
    ask<LapPost[]>('more/circle/lapsOf', [some.map(([id]) => id)]).then((got) => {
      const by = new Map(got.map((p) => [p.id, p]))
      for (const p of got) { people.set(p.author.id, p.author); facts.set(p.id, p) }
      for (const [id, ok] of some) ok(by.get(id))
    }, (e: unknown) => { for (const f of no) f(e) })
  }
}
export async function lapsOf(ids: readonly string[], _r?: Reader): Promise<Map<string, LapPost>> {
  const got = await Promise.all([...new Set(ids)].map(one))
  return new Map(got.flatMap((p) => (p ? [[p.id, { ...p }] as const] : [])))   // a copy: a page may change its own
}
