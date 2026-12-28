// Who reads, and what they may see (WEB-204). EVERY feature asks `visible` before it shows a record, and `mayReach` before it makes one for
// somebody: blocks, mutes and visibility are decided here and nowhere else. A server would answer the same by the session.
import { api } from '../social/api'
import { SocialError, type Commenters, type Conditions, type LapPost, type Messagers, type Privacy, type Track, type User, type VehicleClass, type Visibility } from '../social/contracts'
import { ME, has, type LocalApi } from '../social/localApi'

export interface Reader {
  /** Null: signed out. */
  me: User | null
  /** Also while signed out; what `by` in a record is. */
  id: string
  /** Everyone there is, blocked ones too: ask `visible`. */
  person(id: string): User | undefined
  byHandle(handle: string): User | undefined
  people: readonly User[]
  /** An invented driver of the sample content. */
  sample(id: string): boolean
  /** The laps the reader may see, newest first; those kept here without their trace: `lapsOf` has them whole. */
  posts: readonly LapPost[]
  lap(id: string): LapPost | undefined
  /** Without its outline, which is most of it: `outlineOf`. */
  track(id: string): Omit<Track, 'outline'> | undefined
  follows(who: string, whom: string): boolean
  blocked(id: string): boolean
  muted(id: string): boolean
  privacy: Privacy
}

/** What a page will look for in `posts`, `person`, `byHandle` and `track`, said beforehand. Here all of it is there and nobody asks; online (`VITE_ONLINE`)
 *  `posts` are one's own, some new ones and these: web/online/reader.ts. */
export interface Scope {
  track?: string
  vehicleClass?: VehicleClass
  conditions?: Conditions
  /** By id, or by handle: that person is known then, whether they have a lap or not. */
  author?: string
  handle?: string
  /** Its members' laps, and those that came as files. */
  club?: string
  /** What a caption, a driver, a track, a class has in it. */
  text?: string
  tracks?: readonly string[]
  /** With `track` and `vehicleClass`: each driver's best alone, so many. */
  best?: number
  /** Every driver's best on so many boards, those last driven on. */
  boards?: number
  /** Besides these also whom the reader knows and follows, and others' new laps: online they come only where they are asked for. */
  all?: true
}
/** What every page may ask for: a line, where all of `Reader` is hundreds of people and laps. */
export type Self = Pick<Reader, 'me' | 'id' | 'privacy' | 'sample' | 'blocked' | 'muted'>
/** The outline of one track. */
export const outlineOf = async (id: string): Promise<Track['outline']> => (await (api as LocalApi).state()).tracks.find((t) => t.id === id)?.outline ?? []
export function reader(about?: Scope): Promise<Reader>
export async function reader(): Promise<Reader> {
  const s = await (api as LocalApi).state(), id = (api as LocalApi).reader
  const people = new Map(s.people.map((u) => [u.id, u])), laps = new Map(s.posts.map((p) => [p.id, p])), friends = new Set(s.friends.map((u) => u.id))
  return {
    me: s.me, id, people: s.people, posts: s.posts, privacy: s.privacy,
    person: (id) => people.get(id), byHandle: (h) => s.people.find((u) => u.handle === h),
    sample: (id) => id !== ME && !friends.has(id),
    lap: (id) => laps.get(id), track: (id) => s.tracks.find((t) => t.id === id),
    follows: (who, whom) => has(s.acts.follow, who, whom),
    blocked: (who) => has(s.acts.block, id, who) || has(s.acts.block, who, id),
    muted: (who) => has(s.acts.mute, id, who),
  }
}

// Online each asks for less of it (SRV-85); here all of it is at hand.
export const whoReads = (): Promise<Self> => reader()
/** And whom they follow. */
export const withTies = (): Promise<Self & Pick<Reader, 'follows'>> => reader()
/** And all of those people. */
export const withCircle = (): Promise<Self & Pick<Reader, 'follows' | 'people'>> => reader()
/** And their own laps, with those kept from files: no others' laps, and `follows` says nothing. */
export const withOwn = (): Promise<Reader> => reader()
/** And the last ones of others. */
export const withLaps = (): Promise<Reader> => reader()

export interface Seen {
  /** Whose doing it is: the id. */
  by: string
  /** Absent: whoever may see the laps. */
  visibility?: Visibility
  /** Everyone else it is about. */
  with?: readonly string[]
  /** The laps without which there is nothing to show. */
  laps?: readonly string[]
}
/** Whether the reader may see this. `list`: among others, where the muted are left out too; 'page': its own page, asked for by name. */
export function visible(is: Self, x: Seen, where: 'list' | 'page' = 'list'): boolean {
  const r = is as Reader   // here it always is; online the server has looked before it answered
  if ([x.by, ...(x.with ?? [])].some((id) => id !== r.id && (r.blocked(id) || !r.person(id)))) return false
  if (where === 'list' && x.by !== r.id && r.muted(x.by)) return false
  if (x.laps?.some((id) => !r.lap(id))) return false
  return x.by === r.id || !x.visibility || x.visibility === 'public' || (x.visibility === 'followers' && r.follows(r.id, x.by))
}
/** The widest a record about these laps may be shown: never wider than the narrowest of them. A lap out of a file: to nobody else. */
export const widest = (laps: readonly LapPost[]): Visibility =>
  laps.some((p) => p.visibility === 'private' || p.source) ? 'private' : laps.some((p) => p.visibility === 'followers') ? 'followers' : 'public'

/** Whether the reader may comment, write or publish a comparison to or about `whom`, by that person's own rule. */
export function mayReach(r: Self & Pick<Reader, 'follows'>, whom: string, rule: Commenters | Messagers = 'everyone'): boolean {
  if (whom === r.id) return true
  if (r.blocked(whom)) return false
  return rule === 'everyone' || (rule === 'followers' && r.follows(r.id, whom)) || ((rule === 'following' || rule === 'only') && r.follows(whom, r.id))
}

/** For an act: who does it. Signed out it is refused; a page then opens the sign-in and does the act after it (actions.ts `asMe`). */
export function signedIn(r: Self): User {
  if (!r.me) throw new SocialError('signed-out', 'Make a profile first: a name is enough.')
  return r.me
}
export const lost = (what = 'That'): SocialError => new SocialError('not-found', `${what} isn't here any more.`)
/** The laps of these ids that the reader may see, whole. */
export async function lapsOf(ids: readonly string[], r?: Reader): Promise<Map<string, LapPost>> {
  const from = r ?? (await reader()), found = [...new Set(ids)].flatMap((id) => from.lap(id) ?? [])
  return new Map((await (api as LocalApi).dress(found)).map((p) => [p.id, p]))
}
