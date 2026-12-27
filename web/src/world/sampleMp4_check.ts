// The sample films' own MP4 (sampleMp4.ts), read back by mediabunny as any reader would: `npm run check -- mp4`.
import { BufferSource, EncodedPacketSink, Input, MP4 } from 'mediabunny'
import { type Frame, head, piece, whole } from './sampleMp4'

let n = 0
const is = (got: unknown, want: unknown, what: string) => { n++; const [a, b] = [got, want].map((x) => JSON.stringify(x)); if (a !== b) throw new Error(`${what}: ${a}, not ${b}`) }
// SPS and PPS of 960 by 540, High, bt709.
const avcC = Uint8Array.from([1, 100, 0, 31, 255, 225, 0, 30, 103, 100, 0, 31, 172, 178, 1, 224, 34, 253, 224, 45, 64, 64, 64, 80, 0, 0, 3, 0, 16, 0, 0, 3, 3, 192, 241, 131, 36, 128, 1, 0, 6, 104, 235, 195, 203, 34, 192, 253, 248, 248, 0])
const C: VideoDecoderConfig = { codec: 'avc1.64001f', codedWidth: 960, codedHeight: 540, description: avcC, colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } }, FPS = 30
/** One slice each, of its own length and with its own number in it. */
const all: Frame[] = Array.from({ length: 75 }, (_, i) => { const body = 5 + (i * 7) % 40, data = new Uint8Array(4 + body).fill(i); data.set([0, 0, 0, body, i % 30 ? 0x41 : 0x65]); return { key: i % 30 === 0, n: i, data } })
/** The same as an encoder gives them that looks ahead (Firefox's on Windows and Linux may): two pictures wait for the one after them. */
const ahead: Frame[] = all.map((f, i) => { const g = i % 30, last = Math.min(29, 74 - (i - g)); return { ...f, n: g === 0 ? i : g % 3 ? (g - g % 3 + 3 > last ? i : i + 1) : i - 2 } })
const bytes = (...p: Uint8Array[]) => { const b = new Uint8Array(p.reduce((s, x) => s + x.length, 0)); let at = 0; for (const x of p) { b.set(x, at); at += x.length } return b }
async function read(b: Uint8Array<ArrayBuffer>) {
  const t = (await new Input({ source: new BufferSource(b.buffer), formats: [MP4] }).getPrimaryVideoTrack())!, got: { i: number; long: number; key: boolean; data: Uint8Array }[] = []
  for await (const p of new EncodedPacketSink(t).packets()) got.push({ i: Math.round(p.timestamp * FPS), long: Math.round(p.duration * FPS), key: p.type === 'key', data: p.data })
  const c = (await t.getDecoderConfig())!
  return { got, c: { ...c, description: [...new Uint8Array(ArrayBuffer.isView(c.description) ? c.description.buffer.slice(c.description.byteOffset, c.description.byteOffset + c.description.byteLength) as ArrayBuffer : c.description as ArrayBuffer)] } }
}
const same = (r: Awaited<ReturnType<typeof read>>, want: readonly (Frame | null)[], from: number, what: string) => {
  is([r.c.codedWidth, r.c.codedHeight, r.c.description, r.c.colorSpace?.primaries, r.c.colorSpace?.fullRange], [960, 540, [...avcC], 'bt709', false], `${what}: what it is`)
  const there = want.flatMap((f, i) => (f ? [i] : []))
  const order = [...there].sort((a, b) => want[a]!.n - want[b]!.n)
  is(r.got.map((p) => [p.i, p.key]), order.map((i) => [from + i, want[i]!.key]), `${what}: in the encoder's order, each at its own time`)
  if (order.every((i, k) => i === there[k])) is(r.got.map((p) => p.long), there.map((i, k) => (there[k + 1] ?? want.length) - i), `${what}: for how long each stands`)
  is(r.got.every((p, k) => Buffer.compare(p.data, want[order[k]!]!.data) === 0), true, `${what}: each picture's own bytes`)
}
const gap = all.map((f, i) => (i === 29 || i === 40 || i === 41 ? null : f)), turns = (a: readonly (Frame | null)[], from: number) => a.length <= from ? [] : [30, 60, 75].filter((e) => e > from).map((e, k, l) => piece(a.slice(k ? l[k - 1]! : from, e), k ? l[k - 1]! : from, k + 1))
same(await read(whole(C, FPS, all)), all, 0, 'one file')
same(await read(whole(C, FPS, gap)), gap, 0, 'one file, three pictures left out')
same(await read(bytes(head(C, FPS), ...turns(all, 0))), all, 0, 'in pieces')
same(await read(bytes(head(C, FPS), ...turns(gap, 0))), gap, 0, 'in pieces, three left out')
same(await read(bytes(head(C, FPS), ...turns(all, 30))), all.slice(30), 30, 'in pieces, from its second second on')
same(await read(whole(C, FPS, ahead)), ahead, 0, 'one file, pictures ahead of their turn')
same(await read(bytes(head(C, FPS), ...turns(ahead, 0))), ahead, 0, 'in pieces, pictures ahead of their turn')
is((await read(whole({ ...C, colorSpace: undefined }, FPS, all))).got.length, 75, 'colours nobody named')
console.log(`mp4: ${n} answers of a reader about the sample films' files`)
