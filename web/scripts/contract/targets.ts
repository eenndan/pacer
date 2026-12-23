// The implementations of `SocialApi` the suite runs against (WEB-110). Another one is a line in `targets`.
//
// The suite speaks to a target through the interface alone. What the interface cannot do, a target does for it: let
// other people act, show what storage holds, write what an older version wrote, break the storage. A hook left out
// makes the checks that need it a skip, reported by name.

import { clipFile } from '../../src/social/clipStore'
import { SocialError, type LapPost, type SocialApi, type SocialErrorCode } from '../../src/social/contracts'
import { LocalApi } from '../../src/social/localApi'
import { getAll, write } from '../../src/store/db'

export interface Target {
  /** A client of the same reader over the same content. Opened again, it is what a reload sees. */
  open(): SocialApi
  /** The same content read by another of its people, signed in (WEB-111). */
  as?(handle: string): SocialApi
  /** Makes the clip `bytes` ready to be handed over by `setMedia`, and answers with the Blob to hand over. */
  clip(postId: string, bytes: Uint8Array<ArrayBuffer>): Promise<Blob>
  /** Other people like, comment on and beat each of the laps shared so far, and someone follows their author. */
  othersReact?(): Promise<void>
  /** The names of the files storage holds for a lap. */
  filesOf?(postId: string): Promise<string[]>
  /** Puts in storage what the first version wrote of a lap like `like`, a comment, a like and a follow (of the
   *  driver `followed`), and of a clip that no longer is there; answers with the ids of the two laps. */
  older?(like: LapPost, followed: string): Promise<{ plain: string; filmed: string }>
  /** This much time passes, ms. */
  later?(ms: number): void
  /** Whether storage still holds a text anywhere (WEB-117). */
  holds?(text: string): Promise<boolean>
  /** Storage refuses every write from here on. */
  breakStorage?(): void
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
  later(ms) {
    const now = Date.now
    Date.now = () => now() + ms
  },
  holds: async (text) => JSON.stringify(await getAll('social')).includes(text),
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
}

/** `target` as if over HTTP: every question and answer is JSON text on its way (the bytes of a clip apart), an error a
 *  code and a line, and answers take a moment and may overtake each other. */
const overJson = (target: Target): Target => {
  /** As text and back; a Blob in it (LapFiles, WEB-115) goes beside the text, as in a form. */
  const text = (v: unknown): unknown => {
    if (v === undefined) return undefined
    const blobs: Blob[] = []
    return JSON.parse(JSON.stringify(v, (_, x: unknown) => (x instanceof Blob ? { $blob: blobs.push(x) - 1 } : x)), (_, x: { $blob?: number } | null) => (x && typeof x === 'object' && x.$blob !== undefined ? blobs[x.$blob] : x))
  }
  const far = (api: SocialApi): SocialApi => new Proxy(api, {
    get: (_, name: keyof SocialApi) => async (...args: unknown[]) => {
      await new Promise((r) => setTimeout(r, Math.random() * 3))
      try {
        return text(await (api[name] as (...a: unknown[]) => Promise<unknown>)(...(name === 'setMedia' ? args : args.map(text))))
      } catch (e) {
        if (!(e instanceof SocialError)) throw e
        const { code, message } = JSON.parse(JSON.stringify({ code: e.code, message: e.message })) as { code: SocialErrorCode; message: string }
        throw new SocialError(code, message)
      }
    },
  })
  return { ...target, open: () => far(target.open()), ...(target.as ? { as: (handle: string) => far(target.as!(handle)) } : {}) }
}

export const targets: Record<string, Target> = {
  local,
  'local-over-json': overJson(local),
}
