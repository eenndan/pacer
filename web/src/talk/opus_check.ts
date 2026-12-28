// Of opus.ts: what a browser records comes back with every packet, a length and an index, as mediabunny reads it, who knows all of both; what is no single voice is refused, and nothing of a stranger's hangs.
import { BufferSource, EncodedPacketSink, Input, OGG, WEBM } from 'mediabunny'
import { readVoice, writeVoice, type Voice } from './opus'

let failed = 0, n = 0
const ok = (what: string, is: boolean, more = '') => { n++; if (!is) { failed++; console.log(`FAIL  ${what} ${more}`) } }
const text = (s: string) => [...s].map((c) => c.charCodeAt(0)), HEAD = new Uint8Array([...text('OpusHead'), 1, 1, 0x38, 1, 0x80, 0xbb, 0, 0, 0, 0, 0])
/** 20 ms each (its first byte says so), of every length a page of an Ogg writes in another way. */
const packets = Array.from({ length: 700 }, (_, i) => ({ at: i * 20, n: 960, data: new Uint8Array([0x78, ...Array.from({ length: [40, 254, 255, 510, 90][i % 5]! - 1 }, (_, k) => (i * 7 + k * 13) & 255)]) }))
const voice: Voice = { head: HEAD, packets, end: 14_000 }
async function by(bytes: Uint8Array<ArrayBuffer>) {
  const input = new Input({ source: new BufferSource(bytes), formats: [WEBM, OGG] }), track = (await input.getPrimaryAudioTrack())!, all: { at: number; data: Uint8Array }[] = []
  for await (const p of new EncodedPacketSink(track).packets()) all.push({ at: p.timestamp * 1000, data: p.data })
  const there = await new EncodedPacketSink(track).getPacket(9.005)
  return { all, codec: await track.getCodec(), channels: await track.getNumberOfChannels(), length: await track.computeDuration(), there: (there?.timestamp ?? -1) * 1000 }
}
const same = (a: Uint8Array, b: Uint8Array | undefined) => !!b && Buffer.from(a).equals(Buffer.from(b)), refused = (b: Uint8Array) => { try { readVoice(b); return '' } catch (e) { return (e as Error).message } }
/** What Opus needs before its first sound, ms: both kinds say so, and who reads them takes it off. */
const skip = 312 / 48
for (const [type, late] of [['audio/webm', 0], ['audio/ogg', skip]] as const) {
  const bytes = writeVoice({ ...voice, end: 14_000 - late }, type), is = await by(bytes), back = readVoice(bytes)
  ok(`${type}: every packet at its time`, is.all.length === 700 && is.all.every((p, i) => same(packets[i]!.data, p.data) && Math.abs(p.at + skip - packets[i]!.at) < 1), `${is.all.length} ${is.all[0]?.at} ${is.all[1]?.at}`)
  ok(`${type}: Opus of one channel, 14 s`, is.codec === 'opus' && is.channels === 1 && Math.abs(is.length - 14) < 0.03, `${is.codec} ${is.channels} ${is.length}`)
  ok(`${type}: a place in it is found`, Math.abs(is.there - 9000) < 21, String(is.there))
  ok(`${type}: read again it is the same, byte for byte`, same(bytes, writeVoice(back, type)))
  ok(`${type}: broken off, what was whole is there`, readVoice(bytes.slice(0, bytes.length >> 1)).packets.length > 250)
  // One byte another, or the file cut: an answer or a refusal, and soon.
  let r = 7, worst = 0
  for (let i = 0; i < 3000; i++) {
    const b = bytes.slice(0, i % 3 ? bytes.length : (r % bytes.length) + 1)
    for (let k = 0; k < 3; k++) { r = (Math.imul(r, 1103515245) + 12345) >>> 0; b[r % (i % 2 ? 400 : b.length)] = r >>> 24 }
    const t = performance.now()
    try { const v = readVoice(b); if (v.packets.length && v.packets.length <= 25_000 && v.end < 62_000) writeVoice(v, type) } catch (e) { if (!/^(not a sound|not one voice)$/.test((e as Error).message)) ok(`${type}: a broken one is refused in words`, false, String(e)) }
    worst = Math.max(worst, performance.now() - t)
  }
  ok(`${type}: none of 3,000 broken ones holds the page`, worst < 500, `${worst} ms`)
}
// As Chrome's recorder writes it: no length of the whole nor of its parts, no index.
const open = [0x01, 255, 255, 255, 255, 255, 255, 255], el = (id: number[], ...d: number[]) => [...id, 0x40 | (d.length >> 8), d.length & 255, ...d], track = (...more: number[]) => el([0xae], ...el([0xd7], 1), ...el([0x83], 2), ...el([0x86], ...text('A_OPUS')), ...el([0x63, 0xa2], ...HEAD), ...more)
const chrome = (tracks: number[], flags = 0x80, kind = 0xa3) => new Uint8Array([...el([0x1a, 0x45, 0xdf, 0xa3], ...el([0x42, 0x82], ...text('webm'))), 0x18, 0x53, 0x80, 0x67, ...open, ...el([0x15, 0x49, 0xa9, 0x66], ...el([0x2a, 0xd7, 0xb1], 0x0f, 0x42, 0x40)), ...el([0x16, 0x54, 0xae, 0x6b], ...tracks),
  ...[0, 1, 2].flatMap((c) => [0x1f, 0x43, 0xb6, 0x75, ...open, ...el([0xe7], (c * 200) >> 8, (c * 200) & 255), ...packets.slice(c * 10, c * 10 + 10).flatMap((p, i) => { const b = el([kind], 0x81, 0, i * 20, flags, ...p.data); return kind === 0xa1 ? el([0xa0], ...b) : b })])])
for (const kind of [0xa3, 0xa1]) { const v = readVoice(chrome(track(), 0x80, kind)); ok('a recording without lengths', v.packets.length === 30 && v.end === 600 && v.packets.every((p, i) => p.at === i * 20 && same(p.data, packets[i]!.data)), `${v.packets.length} ${v.end}`) }
ok('two voices', refused(chrome([...track(), ...track()])) === 'not one voice')
ok('several packets in a block', refused(chrome(track(), 0x86)) === 'not one voice')
ok('a voice that is packed or locked', refused(chrome(track(...el([0x6d, 0x80], 1)))) === 'not one voice')
ok('a voice of another kind', refused(chrome(el([0xae], ...el([0xd7], 1), ...el([0x83], 1), ...el([0x86], ...text('V_VP8'))))) === 'not one voice')
const one = writeVoice({ ...voice, packets: packets.slice(0, 9), end: 170 }, 'audio/ogg')
ok('an Ogg with another behind it', refused(new Uint8Array([...one, ...one])) === 'not one voice')
ok('an Ogg that ends within a packet keeps that end', readVoice(one).end === 170, String(readVoice(one).end))
for (const [what, b] of [['nothing', []], ['a page of HTML', text('<html><body>'.repeat(9))], ['only its first bytes', [0x1a, 0x45, 0xdf, 0xa3]], ['only an Ogg’s', text('OggS')]] as const) ok(what, !!refused(new Uint8Array(b)))
console.log(failed ? `${failed} of ${n} failed` : `voices: ${n} answers`)
process.exit(failed ? 1 : 0)
