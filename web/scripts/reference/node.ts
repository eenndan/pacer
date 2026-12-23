// What localApi.ts and its chunks ask of a browser, for the reference server (WEB-146). Imported before any of them.

import { resolveObjectURL } from 'node:buffer'
import { ALL_FORMATS, BlobSource, Input } from 'mediabunny'

/** Web Locks, as much as is asked for: one holder at a time, in the order they came. */
const held = new Map<string, Promise<unknown>>()
const locks = {
  async request(name: string, a: unknown, b?: unknown): Promise<unknown> {
    const f = (b ?? a) as (lock: object | null) => unknown, o = (b ? a : {}) as { ifAvailable?: boolean }, before = held.get(name)
    if (before && o.ifAvailable) return f(null)
    const work = (async () => { await before?.catch(() => {}); return f({ name }) })()
    held.set(name, work)
    try { return await work } finally { if (held.get(name) === work) held.delete(name) }
  },
  query: async () => ({ held: [...held.keys()].map((name) => ({ name })) }),
}

/** What checkClip (lapFile.ts) asks a <video>: whether it is one, its size and its length. Read from the file's index: nothing here
 *  decodes a frame, so a clip whose pictures are damaged passes (docs/social/BACKEND.md). */
class Video {
  onloadeddata = () => {}
  onerror = () => {}
  readyState = 0; videoWidth = 0; videoHeight = 0; duration = 0
  set src(url: string) {
    void (async () => {
      const input = new Input({ source: new BlobSource(resolveObjectURL(url) as Blob), formats: ALL_FORMATS }), t = (await input.getPrimaryVideoTrack())!
      Object.assign(this, { videoWidth: t.displayWidth, videoHeight: t.displayHeight, duration: await input.computeDuration(), readyState: 2 })
    })().then(() => this.onloadeddata(), () => this.onerror())
  }
  removeAttribute(): void {}
  load(): void {}
}
/** A JPEG by its marks, from its first to its last: again no decoder. */
async function createImageBitmap(b: Blob): Promise<{ close(): void }> {
  const a = new Uint8Array(await b.arrayBuffer()), n = a.length
  if (!(a[0] === 0xff && a[1] === 0xd8 && a[n - 2] === 0xff && a[n - 1] === 0xd9)) throw new Error('no JPEG')
  return { close() {} }
}

const g = globalThis as Record<string, unknown>
g.self = globalThis
g.document = { body: { classList: { contains: () => false } }, createElement: () => new Video(), querySelectorAll: () => [] }
g.createImageBitmap = createImageBitmap
g.IDBKeyRange = { bound: (lower: string, upper: string) => ({ lower, upper }) }   // store.ts knows this one kind
Object.defineProperty(navigator, 'locks', { value: locks, configurable: true })
// Between the tabs of one browser: here a stream to each page does it (server.ts).
delete g.BroadcastChannel
