// Stands in for src/community/reader.ts in the online build: who reads, whom they know, and laps, asked of the server. It answers only what the reader may
// see, so nothing is decided here; `Reader` stays a thing one looks into without waiting, over a circle that has an end: one's own laps and files, some new ones,
// the people one follows, is followed by, or muted. A page that looks for others says for which (`Scope`), and what has come once is known from then on.
import type { Commenters, LapPost, Messagers, Privacy, Track, User, Visibility } from '../src/social/contracts'
import { SocialError } from '../src/social/contracts'
import type { Reader, Scope, Seen } from '../src/community/reader'
import { onKept } from '../src/community/store'
import { onGone } from '../src/social/gone'
import { onWho } from './seen'
import { ask, onAsked } from './wire'

export type { Reader, Scope, Seen }

/** What most laps have alike is left out of the hundreds that come (server/src/domains/circle.ts). */
const USUAL = { caption: '', visibility: 'public', likedByMe: false } satisfies Partial<LapPost>
type Bare = Omit<LapPost, 'author' | 'track' | keyof typeof USUAL> & Partial<Pick<LapPost, keyof typeof USUAL>> & { author: string; track: string }
interface Found { people: User[]; tracks: Omit<Track, 'outline'>[]; posts: Bare[] }
interface Circle extends Found { me: User | null; privacy: Privacy | null; follows: string[]; followers: string[]; muted: string[]; blocked: string[] }

/** An answer stands this long, if nothing says before that something changed. */
const STANDS_MS = 20_000, MOST = 400, AT_ONCE = 100
const people = new Map<string, User>(), tracks = new Map<string, Omit<Track, 'outline'>>(), outlines = new Map<string, Promise<Track['outline']>>(), facts = new Map<string, LapPost>()
let circle: { at: number; is: Promise<{ c: Circle; posts: LapPost[] }> } | null = null
const scopes = new Map<string, { at: number; is: Promise<LapPost[]> }>(), whole = new Map<string, { at: number; is: Promise<LapPost | undefined> }>()
const old = (x: { at: number } | null | undefined): boolean => !x || Date.now() - x.at > STANDS_MS
const trim = (m: Map<string, unknown>, most: number): void => { for (const k of m.keys()) { if (m.size <= most) break; m.delete(k) } }

/** Forgets the answers. `all`: another person reads, or fewer may be seen: also who and what was ever met. */
export function anew(all = false): void {
  circle = null
  scopes.clear()
  whole.clear()
  if (all) { people.clear(); tracks.clear(); outlines.clear(); facts.clear() }
}
onGone(() => anew(true))
onWho(() => anew(true))
onKept((names) => { if (names.some((n) => /^(people|laps|circle|privacy)$/.test(n))) anew() })
onAsked((path) => { if (/^social\/(signIn|signOut|block|mute)$|^more\/account\/(?!state)/.test(path)) anew(true); else if (/^social\/(updateMe|setPrivacy|follow|share|setMedia|editPost|setVisibility|importPost|remove|removeAll|like|save|comment|deleteComment|restoreComment|renameTrack|unweigh|setGoal|dropGoal)$/.test(path)) anew() })

function met(f: Found): LapPost[] {
  for (const u of f.people) people.set(u.id, u)
  for (const t of f.tracks) tracks.set(t.id, t)
  return f.posts.flatMap((p) => { const author = people.get(p.author), t = tracks.get(p.track); if (!author || !t) return []; const { id, name, country, lengthM } = t, post = { ...USUAL, ...p, author, track: { id, name, country, lengthM } } as LapPost; facts.set(p.id, post); return [post] })
}
async function look(): Promise<{ c: Circle; posts: LapPost[] }> { const c = await ask<Circle>('more/circle/reader'); return { posts: met(c), c } }
function scoped(about: Scope): Promise<LapPost[]> {
  const key = JSON.stringify(about), had = scopes.get(key)
  if (had && !old(had)) return had.is
  const is = ask<Found>('more/circle/lapsAt', [about]).then(met)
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
export async function reader(about?: Scope): Promise<Reader> {
  if (old(circle)) { const is = look(), mine = { at: Date.now(), is }; circle = mine; is.catch(() => { if (circle === mine) circle = null }) }
  const [{ c, posts }, more] = await Promise.all([circle!.is, about ? scoped(about) : []])
  const id = c.me?.id ?? 'nobody', follows = new Set(c.follows), followers = new Set(c.followers), muted = new Set(c.muted), blocked = new Set(c.blocked)
  const all = more.length ? [...new Map([...posts, ...more].map((p) => [p.id, p])).values()].sort(newer) : posts, here = new Map(all.map((p) => [p.id, p]))
  return {
    me: c.me, id, posts: all, people: [...new Map([...c.people, ...more.map((p) => p.author), ...(about?.handle ? [...people.values()].filter((u) => u.handle === about.handle) : [])].map((u) => [u.id, u])).values()], privacy: c.privacy ?? { visibility: 'public', comments: 'everyone' },
    person: (x) => people.get(x), byHandle: (h) => c.people.find((u) => u.handle === h) ?? [...people.values()].find((u) => u.handle === h),
    // To the pages: somebody who is reached here, and not by a file.
    sample: (x) => x !== id && !x.startsWith('f:'),
    lap: (x) => here.get(x) ?? facts.get(x), track: (x) => tracks.get(x),
    follows: (who, whom) => (who === id ? follows.has(whom) : whom === id && followers.has(who)), blocked: (x) => blocked.has(x), muted: (x) => muted.has(x),
  }
}

/** What came was fit to be seen; here only the muted are left out of lists. */
export const visible = (r: Reader, x: Seen, where: 'list' | 'page' = 'list'): boolean => ![x.by, ...(x.with ?? [])].some((id) => id !== r.id && r.blocked(id)) && !(where === 'list' && x.by !== r.id && r.muted(x.by))
/** As src/community/reader.ts has them. */
export const widest = (laps: readonly LapPost[]): Visibility => (laps.some((p) => p.visibility === 'private' || p.source) ? 'private' : laps.some((p) => p.visibility === 'followers') ? 'followers' : 'public')
export function mayReach(r: Reader, whom: string, rule: Commenters | Messagers = 'everyone'): boolean {
  return whom === r.id || (!r.blocked(whom) && (rule === 'everyone' || (rule === 'followers' && r.follows(r.id, whom)) || (rule === 'following' && r.follows(whom, r.id))))
}
export function signedIn(r: Reader): User { if (!r.me) throw new SocialError('signed-out', 'Sign in first.'); return r.me }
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
