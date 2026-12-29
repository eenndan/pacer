// The implementations of `SocialApi` the suite runs against (WEB-110). Another one is a line in `targets`.
//
// The suite speaks to a target through the interface alone. What the interface cannot do, a target does for it: let
// other people act, show what storage holds, write what an older version wrote, break the storage. A hook left out
// makes the checks that need it a skip, reported by name.

import { clipFile, removeClip } from '../../src/social/clipStore'
import { SocialError, type LapPost, type SocialApi, type SocialErrorCode } from '../../src/social/contracts'
import { LocalApi } from '../../src/social/localApi'
import * as mineOf from '../../src/social/mine'
import * as library from '../../src/social/libraryWork'
import { getAll, write } from '../../src/store/db'
import * as pbs from '../../src/store/pbs'
import * as sessions from '../../src/store/sessions'
import { api as online } from '../../online/api'
import { again } from '../../online/live'
import { ask as askServer } from '../../online/wire'
import { httpApi } from '../reference/httpApi'
import { PATH, inPlace, pack, placed, unpack } from '../reference/wire'
import { draftOf, lapsOf } from './suite'

export interface Target {
  /** A client of the same reader over the same content. Opened again, it is what a reload sees. */
  open(): SocialApi
  /** The same content read by another of its people, signed in (WEB-111). */
  as?(handle: string): SocialApi
  /** Makes the clip `bytes` ready to be handed over by `setMedia`, and answers with the Blob to hand over. */
  clip(postId: string, bytes: Uint8Array<ArrayBuffer>): Promise<Blob>
  /** Other people like, comment on and beat each of the laps shared so far, and someone follows their author. */
  othersReact?(): Promise<void>
  /** A lap they beat one of mine with is made up for it, and goes when mine does (reactions.ts). Not of a target whose others are people. */
  answersGo?: true
  /** One's best is the quickest of all the laps whoever reads may see, also of those for few: one's own of all one has (SRV-102.9). Absent: of public ones alone, as on a machine where nobody else reads. */
  bestBySight?: true
  /** A file is opened for somebody who is signed in: the copy is kept on the server, and has to be someone's. */
  needsAccount?: true
  /** The names of the files storage holds for a lap. */
  filesOf?(postId: string): Promise<string[]>
  /** Puts in storage what the first version wrote of a lap like `like`, a comment, a like and a follow (of the
   *  driver `followed`), and of a clip that no longer is there; answers with the ids of the two laps. */
  older?(like: LapPost, followed: string): Promise<{ plain: string; filmed: string }>
  /** This much time passes, ms. */
  later?(ms: number): void
  /** From here on hardly any time passes, though one thing still comes after the other: the sample drivers answer a comment 20 s and more after it
   *  (community/scenes/threads.ts), which on a slow machine is within a case that counts what was said (WEB-292). Not of a target whose others are people. */
  still?(): void
  /** Whether storage still holds a text anywhere (WEB-117). */
  holds?(text: string): Promise<boolean>
  /** Storage refuses every write from here on. */
  breakStorage?(): void
  /** The next look into `store` is held between what it read and what is made of it, until `go` (WEB-134): what another client, or
   *  another tab, does meanwhile comes in between. `reached`: it has read. */
  hold?(store?: string): { reached: Promise<void>; go: () => void }
  /** The storage is full after so many more records (of `store` alone, if it is named): the change under way comes to nothing, and `mend` makes room again. */
  fullAfter?(records: number, store?: string): { mend: () => void }
  /** The clean-up of a start (WEB-134); how many files it deleted. */
  sweep?(): Promise<number>
  /** A file of a lap `id` as a page leaves it that is closed before it wrote the lap's record. */
  orphan?(id: string, ext: 'mp4' | 'jpg'): Promise<void>
  /** A lap's files are lost, and its record is not. */
  lose?(id: string): Promise<void>
  /** Holds a lap's files as the page does that is writing them; what it answers with lets go. */
  busy?(id: string): Promise<() => void>
  /** The other stores of this browser, which `SocialApi` says nothing of. */
  own?: { pbs: typeof pbs; sessions: typeof sessions; library: typeof library; mine: typeof mineOf }
  /** Every record there is, by its store and key. */
  records?(): Promise<Record<string, unknown>>
}

const DAY = 864e5

const local: Target = {
  open: () => new LocalApi(),
  as: (handle) => new LocalApi(0, undefined, handle),
  // clips.ts has the export worker write the clip in place, and hands over that file.
  async clip(id, bytes) {
    const f = await clipFile(id, 'mp4', true), w = await f.createWritable()
    await w.write(bytes)
    await w.close()
    return f.getFile()
  },
  // The sample drivers react over the hours after a share (reactions.ts): three days pass.
  async othersReact() {
    const now = Date.now
    Date.now = () => now() + 3 * DAY
  },
  answersGo: true,
  later(ms) {
    const now = Date.now
    Date.now = () => now() + ms
  },
  still() {
    let t = Date.now()
    Date.now = () => ++t
  },
  // But for the ids of what changed last (localApi.ts `Rev`): they say nothing of a lap or of what was said.
  holds: async (text) => JSON.stringify((await getAll<{ id: string }>('social')).filter((r) => r.id !== 'rev')).includes(text),
  async filesOf(id) {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true }), out: string[] = []
    for await (const n of dir.keys()) if (n.includes(id)) out.push(n)
    return out
  },
  // As WEB-98 and WEB-100 wrote them: no telemetry, no frame rate, no place of a comment, no shelf.
  async older(like, followed) {
    const { trace, sectorsS, lapTimeS, vehicleClass, conditions } = like
    const post = (id: string, createdAt: number) => ({ id, trackId: like.track.id, lapTimeS, createdAt, vehicleClass, conditions, caption: 'old', visibility: 'public', sectorsS, trace })
    const figures = { bytes: 9, width: 1280, height: 720, durationS: lapTimeS, t: trace.t }
    await write([
      { id: 'profile', user: { id: 'me', handle: 'old_hand', name: 'Old Hand', avatarSeed: 7, homeTrackId: null, bio: '' } },
      { id: 'post:u-old', post: post('u-old', Date.now() - 2000) },
      { id: 'post:u-filmed', post: { ...post('u-filmed', Date.now() - 1000), media: { state: 'ready', video: figures } } },
      { id: 'comment:old', comment: { id: 'old', postId: 'u-old', text: 'an old comment', createdAt: Date.now() - 500 } },
      { id: 'like:u-old' },
      { id: `follow:${followed}` },
      // mine.ts keeps these two beside the posts.
      { id: 'from:u-old', from: 'abc', lapN: 3 }, { id: 'at:abc', at: like.track.id },
      // A page that read the store before looks again only once this has changed (WEB-148).
      { id: 'rev', rev: 'older' },
    ].map((put) => ({ store: 'social' as const, put })))
    return { plain: 'u-old', filmed: 'u-filmed' }
  },
  breakStorage() {
    // As a full disk does it: the request is taken, and its transaction comes to nothing.
    for (const k of ['put', 'delete'] as const) {
      const real = IDBObjectStore.prototype[k] as (v: unknown) => IDBRequest
      IDBObjectStore.prototype[k] = function (this: IDBObjectStore, v: unknown) { const r = real.call(this, v); this.transaction.abort(); return r } as never
    }
    navigator.storage.getDirectory = () => Promise.reject(new DOMException('off', 'SecurityError'))
  },
  hold(store = 'social') {
    let arrived = () => {}, go = () => {}, armed = true
    const reached = new Promise<void>((r) => (arrived = r)), gate = new Promise<void>((r) => (go = r)), mend: (() => void)[] = []
    for (const k of ['get', 'getAll'] as const) {
      const real = IDBObjectStore.prototype[k] as (...a: unknown[]) => IDBRequest
      mend.push(() => (IDBObjectStore.prototype[k] = real as never))
      IDBObjectStore.prototype[k] = function (this: IDBObjectStore, ...a: unknown[]) {
        const r = real.apply(this, a)
        // A read inside a change can't be held, and nothing can come between it and its write.
        if (!armed || this.name !== store || this.transaction.mode !== 'readonly') return r
        armed = false
        Object.defineProperty(r, 'onsuccess', { set: (f: (e: Event) => void) => r.addEventListener('success', (e) => { arrived(); void gate.then(() => f.call(r, e)) }) })
        return r
      } as never
    }
    return { reached, go: () => { for (const f of mend.splice(0)) f(); go() } }
  },
  fullAfter(n, store) {
    // As Chrome does it: what was put is taken, and the transaction ends with the error.
    const real = IDBObjectStore.prototype.put
    let left = n
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, v: unknown) {
      const r = real.call(this, v)
      if ((!store || this.name === store) && left-- <= 0) { Object.defineProperty(this.transaction, 'error', { get: () => new DOMException('full', 'QuotaExceededError') }); this.transaction.abort() }
      return r
    }
    return { mend: () => { IDBObjectStore.prototype.put = real } }
  },
  sweep: async () => (await import('../../src/social/inOut')).sweep(),
  async orphan(id, ext) {
    const w = await (await clipFile(id, ext, true)).createWritable()
    await w.write(new Uint8Array(9))
    await w.close()
  },
  lose: (id) => removeClip(id),
  busy: (id) => new Promise((held) => void navigator.locks.request(`pacer-clip:${id}`, () => new Promise<void>((free) => held(free)))),
  own: { pbs, sessions, library, mine: mineOf },
  async records() {
    const out: Record<string, unknown> = {}
    for (const store of ['sessions', 'cache', 'pbs', 'social'] as const) for (const r of await getAll<{ id?: string; track?: string }>(store)) out[`${store} ${store === 'pbs' ? r.track : r.id}`] = r
    return out
  },
}

/** `target` as if over HTTP: every question and answer is JSON text on its way (the bytes of a clip beside it, as in a form), an error a
 *  code and a line, and answers take a moment and may overtake each other. */
const overJson = (target: Target): Target => {
  /** As the reference server's client sends it and the server reads it (WEB-146, reference/wire.ts), or the other way round. */
  const text = (v: unknown): Promise<unknown> => unpack(new Response(pack(v)))
  const far = (api: SocialApi): SocialApi => new Proxy(api, {
    get: (_, name: keyof SocialApi) => async (...args: unknown[]) => {
      await new Promise((r) => setTimeout(r, Math.random() * 3))
      try {
        const value = await (api[name] as (...a: unknown[]) => Promise<unknown>)(...inPlace(await text(placed(args)) as Record<string, unknown>))
        return (await text({ value }) as { value?: unknown }).value
      } catch (e) {
        if (!(e instanceof SocialError)) throw e
        const { code, message } = JSON.parse(JSON.stringify({ code: e.code, message: e.message })) as { code: SocialErrorCode; message: string }
        throw new SocialError(code, message)
      }
    },
  })
  // The bytes it is sent are a copy: a file of the page's own disk would be stale once the answer has written over it.
  return { ...target, clip: async (_, bytes) => new Blob([bytes], { type: 'video/mp4' }), open: () => far(target.open()), ...(target.as ? { as: (handle: string) => far(target.as!(handle)) } : {}) }
}

/** Where nobody is made up: they come and do it, each a client of their own. */
async function peopleReact(client: (as?: string) => SocialApi): Promise<void> {
  const laps = await lapsOf(client()), me = (await client().me())!, others = [...new Map(laps.filter((p) => p.author.id !== me.id).map((p) => [p.author.id, p.author])).values()].map((u) => client(u.handle))
  for (const [i, p] of laps.filter((q) => q.author.id === me.id).reverse().entries()) {
    const who = (k: number) => others[(i + k) % others.length]!
    for (const k of [0, 1, 2]) await who(k).like(p.id)
    await who(3).comment(p.id, `Tidy lap, number ${i}.`)
    await who(4).follow(me.handle)
    if (p.honour?.kind === 'record' && p.honour.stands) await who(5).share(await draftOf(client(), p, Math.round(p.lapTimeS * 996) / 1000))
  }
}

/** The reference server over HTTP (WEB-146), one for each case, started with --test. What the hooks ask of it goes one after the other,
 *  and before the next call of any client. The other stores of this browser (`own`) and what older builds wrote in it are no server's. */
const reference = (): Target => {
  let asked: Promise<unknown> = Promise.resolve()
  const post = async (hook: string, a: object): Promise<any> => (await fetch(`${PATH}test/${hook}`, { method: 'POST', body: JSON.stringify(a) })).json()
  const ask = (hook: string, a: object = {}): Promise<any> => { const p = asked.then(() => post(hook, a)); asked = p.catch(() => {}); return p }
  const client = (as?: string) => httpApi({ as, before: () => asked })
  return {
    open: () => client(),
    as: client,
    clip: async (_, bytes) => new Blob([bytes], { type: 'video/mp4' }),
    othersReact: () => peopleReact(client),
    later(ms) {
      const now = Date.now
      Date.now = () => now() + ms
      void ask('later', { ms })
    },
    filesOf: (id) => ask('files', { id }),
    holds: (text) => ask('holds', { text }),
    breakStorage: () => void ask('break'),
    hold() {
      void ask('hold')
      return { reached: asked.then(() => post('reached', {})), go: () => void ask('go') }
    },
    fullAfter(records) {
      void ask('room', { records })
      return { mend: () => void ask('room', {}) }
    },
    sweep: () => ask('sweep'),
    orphan: (id, ext) => ask('orphan', { id, ext }),
    lose: (id) => ask('lose', { id }),
    async busy(id) { await ask('busy', { id }); return () => void ask('free', { id }) },
    records: () => ask('records'),
  }
}

/** The backend (SRV-13, server/), one for each case, asked through the online build's own client (online/api.ts). It is started as server/scripts/contract.ts,
 *  which has the hooks, and keeps the cookies of the others (`?jar=`): a page has one. Who signs in does it by name, as a developer may (`more/account/local`). */
const server = (): Target => {
  let handle_ = 'you_there'   // what I am called now: signed out, it is how I come back
  let before: Promise<unknown> = Promise.resolve(), begun: Promise<unknown> | null = null
  const hook = (name: string, a: object = {}): Promise<any> => {
    const p = before.then(async () => ((await (await fetch(`/api/test/${name}`, { method: 'POST', body: JSON.stringify(a) })).json()) as { value: unknown }).value)
    before = p.catch(() => {})
    return p
  }
  const local = (jar = '', handle = handle_): Promise<unknown> => askServer(`more/account/local${jar}`, [handle])
  type Any = (...a: unknown[]) => Promise<unknown>
  const each = (f: (name: keyof SocialApi) => Any): SocialApi => new Proxy({} as SocialApi, { get: (_, name) => (typeof name === 'string' && name !== 'then' ? async (...args: unknown[]) => { await before; return f(name as keyof SocialApi)(...args) } : undefined) })
  const mine = each((name) => async (...args) => {
    await (begun ??= local().then(again))
    // The page would begin anew here (online/api.ts `clean`), and the case with it.
    if (name === 'signOut') { await askServer('social/signOut'); return }
    // The page's own puts a video on its way and answers before it is there (online/send.ts): what the server says to it is asked here.
    if (name === 'setMedia') return askServer('social/setMedia', args)
    if (name === 'signIn' && !(await online.me())) await local()
    const v = await (online[name] as Any)(...args)
    if (name === 'signIn' || name === 'updateMe') handle_ = (v as { handle: string }).handle
    return v
  })
  const others = new Map<string, { api: SocialApi; there: Promise<unknown> | null }>()
  const other = (handle: string): SocialApi => {
    const had = others.get(handle)
    if (had) return had.api
    const jar = `?jar=${handle}`, answer = async (r: Response): Promise<any> => { const a = await r.json() as { value: unknown; error?: { code: SocialErrorCode; message: string } }; if (a.error) throw new SocialError(a.error.code, a.error.message); return a.value }
    const sent = async (v: unknown): Promise<unknown> => (v instanceof Blob ? { $blob: (await answer(await fetch(`/api/blob${jar}`, { method: 'PUT', body: v }))).key } : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(await Promise.all(Object.entries(v).map(async ([k, x]) => [k, await sent(x)]))) : v)
    const it = { there: null as Promise<unknown> | null, api: each((name) => async (...args) => {
      await (it.there ??= local(jar, handle))
      const v = await askServer(`social/${name}${jar}`, await Promise.all(args.map(sent)))
      if (name !== 'exportPost') return v
      const files = v as { lap: unknown; clip?: string; poster?: string }, file = async (url?: string) => (url ? (await fetch(`${url}${jar}`)).blob() : undefined)
      return { lap: files.lap, ...(files.clip ? { clip: await file(files.clip) } : {}), ...(files.poster ? { poster: await file(files.poster) } : {}) }
    }) }
    others.set(handle, it)
    return it.api
  }
  return {
    open() {
      // Somebody signed out who does something is asked to sign in first (online/wire.ts), if they ever touched the page; here nobody is there to answer.
      Object.defineProperty(navigator, 'userActivation', { value: { hasBeenActive: false }, configurable: true })
      return mine
    },
    as: other,
    bestBySight: true,
    needsAccount: true,
    clip: async (_, bytes) => new Blob([bytes], { type: 'video/mp4' }),
    othersReact: () => peopleReact((as) => (as ? other(as) : mine)),
    later(ms) {
      const now = Date.now
      Date.now = () => now() + ms
      void hook('later', { ms })
    },
    filesOf: (id) => hook('files', { id }),
    holds: (text) => hook('holds', { text }),
    breakStorage: () => void hook('break'),
  }
}

export const targets: Record<string, Target> = {
  local,
  'local-over-json': overJson(local),
  reference: reference(),
  server: server(),
}
