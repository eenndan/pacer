// The backup's container (WEB-157): how a `.pacerbackup` is laid out, written and gone through, whatever is in it.
// web/docs/social/BACKUP.md has it byte by byte. A file of any size passes through here 1 MiB at a time, both ways: the
// videos in it can be more than a page may hold.

const MAGIC = 'PACERBAK', MAJOR = 1, MINOR = 3   // 1: `TALK` (WEB-252); 2: a talk in a message or a review (WEB-268); 3: marks on videos without telemetry (SRV-23)
const HEAD = 16, HASH = 32, BLOCK = 1 << 20
/** A text of records; the app's own are a tenth of it at most. */
const TEXT_MAX = 32 * BLOCK
/** Parts of one file: 8,000 laps with their videos are 17,000. A file of nothing but empty ones would take for ever to go through. */
const PARTS_MAX = 100_000
const NAME_MAX = 200, NEAR = 1 << 14

/** Why a file is no backup that can be read, in words that end a sentence. */
export class Unreadable extends Error {}
const no = (why: string): never => { throw new Unreadable(why) }
const cut = () => no('the file is cut short. Copy it once more from where it was saved')
export const damaged = () => no('the file is damaged. Copy it once more from where it was saved')

/** What is in a file, one after the other: `LAPS` and `RECS`, a list as JSON; `FILE`, a video or a picture; `TALK`, the sound of a talk. A reader passes over any other. */
export interface Part { kind: string; name: string; size: number; /** Made when it is asked for: 200,000 of them held the browser up for half a minute. */ body: () => Blob }

const utf8 = new TextEncoder()
export function head(): Blob {
  const h = new DataView(new ArrayBuffer(HEAD))
  utf8.encode(MAGIC).forEach((c, i) => h.setUint8(i, c))
  h.setUint16(8, MAJOR, true)
  h.setUint16(10, MINOR, true)
  return new Blob([h])
}
export function part(kind: string, body: Blob | string = '', name = ''): Blob {
  const b = typeof body === 'string' ? new Blob([body]) : body, n = utf8.encode(name), h = new DataView(new ArrayBuffer(HEAD))
  utf8.encode(kind).forEach((c, i) => h.setUint8(i, c))
  h.setUint32(4, n.length, true)
  h.setBigUint64(8, BigInt(b.size), true)
  return new Blob([h, n, b])   // of a file on disk it holds the place, not the bytes
}

/** The hash of the hashes of each 1 MiB, as a lap file's (LAPFILE.md), taken as the bytes come. */
class Seal {
  private readonly block = new Uint8Array(BLOCK)
  private at = 0
  private readonly hashes: Uint8Array<ArrayBuffer>[] = []
  async take(b: Uint8Array): Promise<void> {
    for (let i = 0; i < b.length;) {
      const n = Math.min(BLOCK - this.at, b.length - i)
      this.block.set(b.subarray(i, i + n), this.at)
      this.at += n
      i += n
      if (this.at === BLOCK) await this.close()
    }
  }
  private async close(): Promise<void> {
    this.hashes.push(new Uint8Array(await crypto.subtle.digest('SHA-256', this.block.subarray(0, this.at))))
    this.at = 0
  }
  async end(): Promise<Uint8Array<ArrayBuffer>> {
    if (this.at) await this.close()
    return new Uint8Array(await crypto.subtle.digest('SHA-256', await new Blob(this.hashes).arrayBuffer()))
  }
}

/** Writes `pieces` one after the other, and the seal: into `to` as they come, or, without it, into a Blob of them for a download.
 *  Answers how many bytes that is. */
export async function write(pieces: AsyncIterable<Blob>, to: FileSystemWritableFileStream | null, step: (bytes: number) => void, signal: AbortSignal): Promise<{ bytes: number; blob: Blob | null }> {
  const seal = new Seal(), all: BlobPart[] = []
  let bytes = 0
  for await (const p of pieces) {
    for (let i = 0; i < p.size; i += BLOCK) {
      signal.throwIfAborted()
      const b = new Uint8Array(await p.slice(i, i + BLOCK).arrayBuffer())
      await seal.take(b)
      await to?.write(b)
      step((bytes += b.length))
    }
    if (!to) all.push(p)
  }
  const end = await seal.end()
  await to?.write(end)
  return { bytes: bytes + HASH, blob: to ? null : new Blob([...all, end], { type: 'application/x-pacerbackup' }) }
}

/** The parts of a file, held against its end and its seal before anything in one is looked at. `step`: how much of it is checked, 0..1. */
export async function read(f: Blob, step: (done: number) => void, signal: AbortSignal): Promise<Part[]> {
  const h = new DataView(await f.slice(0, HEAD).arrayBuffer()), chars = (v: DataView, n: number) => String.fromCharCode(...new Uint8Array(v.buffer, 0, n))
  if (h.byteLength < HEAD || chars(h, 8) !== MAGIC) no('it is not a backup made by Pacer')
  if (h.getUint16(8, true) > MAJOR) no('a newer version of Pacer made it. Reload this page and try again')
  const parts: Part[] = [], end = f.size - HASH
  let near = new Uint8Array(0), near0 = 0   // small parts lie side by side: a read for each took a minute for 200,000 of them
  for (let at = HEAD, last = false; !last;) {
    signal.throwIfAborted()
    if (at + HEAD > end) cut()
    if (parts.length >= PARTS_MAX) damaged()
    if (at < near0 || at + HEAD + NAME_MAX > near0 + near.length) near = new Uint8Array(await f.slice((near0 = at), at + NEAR).arrayBuffer())
    const v = new DataView(near.slice(at - near0, at - near0 + HEAD).buffer), kind = chars(v, 4), n = v.getUint32(4, true), size = Number(v.getBigUint64(8, true)), from = at + HEAD + n
    if (!/^[A-Z ]{4}$/.test(kind) || n > NAME_MAX) damaged()
    if (from + size > end) cut()
    parts.push({ kind, name: n ? new TextDecoder().decode(near.subarray(at - near0 + HEAD, from - near0)) : '', size, body: () => f.slice(from, from + size) })
    at = from + size
    last = kind === 'END '
    if (last && at !== end) damaged()
  }
  const seal = new Seal()
  for (let i = 0; i < end; i += BLOCK) {
    signal.throwIfAborted()
    await seal.take(new Uint8Array(await f.slice(i, Math.min(end, i + BLOCK)).arrayBuffer()))
    step(Math.min(1, (i + BLOCK) / end))
  }
  const is = await seal.end(), said = new Uint8Array(await f.slice(end).arrayBuffer())
  if (is.some((b, i) => b !== said[i])) damaged()
  return parts
}

export async function listOf(p: Part): Promise<unknown[]> {
  if (p.size > TEXT_MAX) damaged()
  const text = await p.body().text()
  let v: unknown
  try { v = JSON.parse(text) } catch { /* below */ }
  return Array.isArray(v) ? v : damaged()
}
