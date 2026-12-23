// Who asks (WEB-146). The rules of the contract are the app's own, localApi.ts and its chunks, run here over one store for
// everybody: so the reference answers as the app does, and whatever a later package changes there changes here.
//
// LocalApi knows one profile of its own ('me') and the sample drivers, any of whom can be its reader (`as`). Here nobody is 'me':
// every browser that comes is an account, which LocalApi takes for one more driver. That leaves this file with what a profile is, who is
// signed out, how long a clip may take, and what a page is to forget.

import { SocialError, type ActivityItem, type LapPost, type MediaUpdate, type ProfileDraft, type ShareDraft, type SocialApi, type User } from '../../src/social/contracts'
import { claim, release } from '../../src/social/clipState'
import { LocalApi, ME, type Op, type Rec, type State } from '../../src/social/localApi'
import { SEED, worldInSteps, type World } from '../../src/social/synthetic'
import type { LapTelemetry } from '../../src/social/contracts'
import { statOf } from './files'
import { accountOf, beginSession, rowOf, rowsUpTo, write } from './store'
import { PATH, type Gone } from './wire'

/** `account:<id>`. `out`: signed out, in the one browser it has. */
interface Account { id: string; account: User; out?: true }
const accounts = (): Account[] => rowsUpTo<Account>('account:~').filter((r) => r.id.startsWith('account:'))

/** The sample content, the same for everybody; made once. */
const telemetry = new Map<string, () => LapTelemetry>()
const sample = ((): World => { const w = worldInSteps(SEED, telemetry); for (;;) { const s = w.next(); if (s.done) return s.value } })()
const invented = (u: User): boolean => sample.users.some((s) => s.id === u.id)

/** A browser that comes for the first time is somebody at once, as LocalApi has it ("nothing asks for a name before a like"). The first
 *  one has the handle the pages know a nameless driver by. */
export async function begin(key: string): Promise<void> {
  const all = accounts(), n = all.length + 1, id = `a-${crypto.randomUUID()}`, taken = new Set(all.map((a) => a.account.handle))
  let handle = 'you'
  for (let i = 2; taken.has(handle); i++) handle = `you_${i}`
  await write([{ store: 'social', put: { id: `account:${id}`, account: { id, handle, name: n > 1 ? `New driver ${n}` : 'New driver', avatarSeed: (7 + 83 * (n - 1)) % 360, homeTrackId: null, bio: '' } } satisfies Account }])
  beginSession(key, id)
}
export const whoIs = accountOf
export const idOf = (handle: string): string | undefined => [...sample.users, ...accounts().map((a) => a.account)].find((u) => u.handle === handle)?.id

/** How long a clip may be in the making without a word: then its page is taken for closed. (LocalApi asks the browser's locks.) */
const CLIP_MS = 15 * 60e3
const waiting = new Map<string, NodeJS.Timeout>()
function making(id: string): void {
  claim(id)
  clearTimeout(waiting.get(id))
  waiting.set(id, setTimeout(() => over(id), CLIP_MS).unref())
}
function over(id: string): void {
  clearTimeout(waiting.get(id))
  waiting.delete(id)
  release(id)
}

/** What is private to LocalApi, and changed here. */
interface Insides {
  making: Promise<World>
  world: World | null
  had: unknown
  made: State | null
  stored(): Promise<{ recs: Map<string, Rec>; rev: string | undefined }>
  look(): Promise<State>
  state(): Promise<State>
  happened(s: State): Promise<ActivityItem[]>
  url(id: string, ext: 'jpg' | 'mp4'): Promise<string | null>
  keep(ops: Op[], s?: State): Promise<void>
  keepProfile(d: ProfileDraft, s: State): Promise<User>
}
const Base = LocalApi as unknown as new () => SocialApi & Insides
const theirs = LocalApi.prototype as unknown as Insides

/** One request's reader. */
export class Reader extends Base {
  private readonly who: string
  private account: Account | undefined
  private out: Account | null = null
  constructor(who: string) {
    super()
    this.who = who
    Object.defineProperty(this, 'reader', { value: who })
    Object.assign(this, { full: telemetry })
  }

  override look(): Promise<State> {
    const rev = rowOf<{ rev: string }>('rev')?.rev, all = accounts(), mine = (this.account = all.find((a) => a.account.id === this.who)), out = mine?.out ? mine : null
    // Signed out, the reader is nobody, and their laps stay under their name: that is what LocalApi makes of a driver it does not
    // find, whose profile is the store's own.
    this.making = Promise.resolve({ ...sample, users: [...sample.users, ...all.filter((a) => a !== out).map((a) => a.account)] })
    // Accounts are no part of what LocalApi keeps from one look to the next: each look is its first.
    this.world = this.made = this.had = null
    this.out = out
    return super.look().then((s) => {
      // The accounts and the rest are of one moment, or both are read again: a change decided from the two is held to `rev` alone.
      if (s.rev !== rev) return this.look()
      s.recs = s.recs.filter((r) => r.id !== 'profile')
      if (!out) s.people = s.people.filter((u) => u.id !== ME)
      s.comments = s.comments.map((c) => { const { sample: _, ...said } = c; return invented(c.author) ? c : said })
      return s
    })
  }
  /** Signed out, a record that says so beside the store's own. */
  override async stored(): ReturnType<Insides['stored']> {
    const found = await super.stored()
    return this.out ? { ...found, recs: new Map([['profile', { id: 'profile', user: this.out.account }], ...found.recs]) } : found
  }
  override async happened(s: State): Promise<ActivityItem[]> {
    return (await super.happened(s)).map(({ sample: _, ...i }) => (invented(i.who) ? { ...i, sample: true } : i))
  }

  /** The address of a file, another one for other bytes. The server asks again who may see it, each time it is asked for. */
  override async url(id: string, ext: 'jpg' | 'mp4'): Promise<string | null> {
    const f = statOf(id, ext)
    return f?.size ? `${PATH}clip/${encodeURIComponent(id)}.${ext}?v=${f.size.toString(36)}-${Math.round(f.mtimeMs).toString(36)}` : null
  }

  override async share(d: ShareDraft): Promise<LapPost> {
    const p = await super.share(d)
    if (p.media?.state === 'preparing') making(p.id)
    return p
  }
  override async setMedia(id: string, u: MediaUpdate): Promise<LapPost> {
    if (u.state === 'preparing' && (await this.state()).own.some((p) => p.id === id)) making(id)
    const p = await super.setMedia(id, u)
    if (u.state !== 'preparing') over(id)
    return p
  }

  /** LocalApi's own checks, of an account's profile. */
  override keepProfile(d: ProfileDraft, s: State): Promise<User> {
    const mine = this.account
    if (!mine) return theirs.keepProfile.call(this, d, s)   // a sample driver: refused there
    const { account: me, id } = mine, others = { users: [...sample.users, ...accounts().map((a) => a.account).filter((u) => u.id !== me.id)] }
    const as = Object.create(this, { reader: { value: ME }, world: { value: others }, keep: { value: (ops: Op[], of?: State) => this.keep(ops.map((o) => ({ put: { id, account: (o.put as { user: User }).user } as never })), of) } }) as Insides
    return theirs.keepProfile.call(as, d, { ...s, me })
  }
  override async signOut(): Promise<void> {
    await this.state()
    if (!this.account) throw new SocialError('forbidden', 'A sample driver stays signed in.')
    await this.keep([{ put: { ...this.account, out: true } as never }])
  }
}

// ---- what a page is to forget (gone.ts) ----------------------------------------------------------------------------------

/** The laps a reader sees now, and which of them their lists leave out. */
export interface View { all: Set<string>; feed: Set<string>; following: Set<string> }
export async function viewOf(who: string): Promise<View> {
  const s = await new Reader(who).state(), me = s.me?.id ?? '', ids = (l: LapPost[]) => new Set(l.map((p) => p.id))
  const feed = s.posts.filter((p) => !s.acts.mute.get(me)?.has(p.author.id))
  return { all: ids(s.posts), feed: ids(feed), following: ids(feed.filter((p) => s.acts.follow.get(me)?.has(p.author.id))) }
}
/** Told as the ids of laps they had seen: a block, a mute or a visibility is not named, nor is whose it was. */
export function goneSince(was: View, now: View): Gone | null {
  const less = (k: keyof View) => [...was[k]].filter((id) => !now[k].has(id)), g = { all: less('all'), feed: less('feed'), following: less('following') }
  return g.all.length || g.feed.length || g.following.length ? g : null
}
