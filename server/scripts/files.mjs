// Files as the pages send them, made here: for trying what the server does with a film and a picture.
const u32 = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255], box = (kind, ...parts) => { const b = parts.flat(); return [...u32(b.length + 8), ...[...kind].map((ch) => ch.charCodeAt(0)), ...b] }, zeros = (n) => Array(n).fill(0)
const text = (s) => [...s].map((ch) => ch.charCodeAt(0)), PLACE = '+55.7558+037.6173/'
export const holds = (b, s = PLACE) => Buffer.from(b).includes(s)
/** The smallest file that says it is a film: no picture in it, but an index as an encoder writes it. `also`: a track more. `where`: with the place in every corner a camera or an editor writes it to. `s`: how long it says it is. */
export const mp4 = ({ w = 640, h = 360, s, codec = 'avc1', also, pack = 'mp4a', first = true, where, long } = {}) => {
  const ms = Math.round(s * 1000), say = (kind) => (where ? [box(kind, text(PLACE))] : []), user = () => (where ? [box('udta', box('\xa9xyz', [0, 18, 0x15, 0xc7], text(PLACE)), box('loci', zeros(6), text(PLACE)))] : [])
  const track = (kind, entry, at) => box('trak', box('tkhd', zeros(40), u32(65536), zeros(12), u32(65536), zeros(12), u32(1 << 30), u32(w << 16), u32(h << 16)), ...user(), box('mdia', box('mdhd', zeros(12), u32(1000), u32(ms), zeros(4)), box('hdlr', zeros(8), text(kind), zeros(13)), box('minf', box('stbl', box('stsd', zeros(4), u32(1), entry),
    box('stsc', zeros(4), u32(1), u32(1), u32(1), u32(1)), box('stsz', zeros(8), u32(1), u32(1000)), box('stco', zeros(4), u32(1), u32(at))))))
  const moov = (at) => box('moov', box('mvhd', zeros(12), u32(1000), u32(ms), zeros(80)), track('vide', box(codec, zeros(24), [w >> 8, w & 255, h >> 8, h & 255], zeros(14), where ? [...text(PLACE), ...zeros(32 - PLACE.length)] : zeros(32), zeros(4), ...say('meta')), at), ...(also ? [track(also, box(pack, zeros(28), ...(pack === 'mp4a' ? [] : [box('dfLa', text('how it is packed'))]), ...say('meta')), at + 1000)] : []), ...user(), ...say('meta'))
  const film = box('mdat', Array(1000).fill(7), Array(1000).fill(also ? 8 : 0), where ? text(PLACE) : [], zeros(1000)), head = [...box('ftyp', text('isom'), zeros(4)), ...(long ? [...u32(1), ...text('uuid'), ...u32(0), ...u32(16 + PLACE.length), ...text(PLACE)] : [])], rest = [...say('uuid'), ...say('free')].flat()
  return new Uint8Array(first ? [...head, ...moov(head.length + moov(0).length + 8), ...film, ...rest] : [...head, ...film, ...moov(head.length + 8), ...rest])
}
/** As a phone writes one: `where`: with the place, a word, and something behind its end. */
export const jpeg = (w = 640, h = 360, where = false) => { const seg = (kind, ...b) => { const d = b.flat(); return [0xff, kind, (d.length + 2) >> 8, (d.length + 2) & 255, ...d] }
  return new Uint8Array([0xff, 0xd8, ...(where ? [...seg(0xe1, text('Exif\0\0MM'), text(PLACE)), ...seg(0xed, text(PLACE)), ...seg(0xfe, text(PLACE))] : []), ...seg(0xdb, zeros(65)), ...seg(0xc0, [8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0]), ...seg(0xda, [1, 1, 0, 0, 63, 0]), ...Array(300).fill(5), 0xff, 0, 0xff, 0xd9, ...(where ? text(PLACE) : [])]) }

// Voices, the smallest that say they are one. `where`: with the place in every corner a program writes words to. What is heard is `VOICE`.
export const VOICE = 'the voice itself'
const opus = [...text('OpusHead'), 1, 1, 0, 0, 0x80, 0xbb, 0, 0, 0, 0, 0], voice = text(VOICE.padEnd(200, '.'))
const idOf = (x) => { const b = []; for (let n = x; n; n = Math.floor(n / 256)) b.unshift(n % 256); return b }, el = (id, ...of) => { const b = of.flat(Infinity); return [...idOf(id), 0x40 | (b.length >> 8), b.length & 255, ...b] }
/** As Chrome and Firefox write it: `open`, without saying how long it is in all. `codec`, `kind` (2 a sound) and `also` (one track more): for one that is none. */
export const webm = ({ where, hide, open = true, codec = 'A_OPUS', kind = 2, also, by = 'Chrome' } = {}) => {
  const note = (id) => (where ? [el(id, text(PLACE))] : []), tags = where ? [el(0x1254c367, el(0x7373, el(0x67c8, el(0x45a3, text('LOCATION')), el(0x4487, text(PLACE)))))] : [], endless = [1, 255, 255, 255, 255, 255, 255, 255]
  const track = (n, type) => el(0xae, el(0xd7, n), el(0x73c5, n), el(0x83, type), ...note(0x536e), ...note(0x258688), ...(hide === 'twice' ? [el(0x86, text(PLACE))] : []), el(0x86, text(codec), hide === 'codec' ? [...zeros(8), ...text(PLACE)] : []), el(0x63a2, hide === 'map' ? [...opus.slice(0, 18), 1, 2, 0, ...text(PLACE)] : opus, where ? text(PLACE) : []), el(0xe1, el(0x9f, 1), ...note(0x4d80)))
  const parts = [el(0x1549a966, el(0x2ad7b1, 15, 66, 64), ...note(0x7ba9), ...note(0x7384), ...note(0x4461), el(0x4d80, text(where ? PLACE : by)), el(0x5741, text(where ? PLACE : by))), ...tags, el(0x1654ae6b, track(1, kind), also ? track(2, also) : []),
    ...(where ? [el(0x1941a469, el(0x61a7, el(0x466e, text(PLACE)), el(0x465c, text(PLACE))))] : [])].flat()
  const heard = [el(0xe7, 0), el(0xa3, 0x81, 0, 0, 0x80, voice), where ? el(0xa3, 0x82, 0, 0, 0x80, text(PLACE)) : [], el(0xa0, el(0xa1, 0x81, 0, 20, 0, voice), ...note(0x75a1))].flat(), cluster = open ? [0x1f, 0x43, 0xb6, 0x75, ...endless, ...heard] : el(0x1f43b675, heard)
  const all = [...parts, ...cluster, ...tags.flat()]
  return new Uint8Array([...el(0x1a45dfa3, el(0x4286, 1), el(0x4282, text('webm'), hide === 'kind' ? [...zeros(8), ...text(PLACE)] : []), ...note(0xec)), 0x18, 0x53, 0x80, 0x67, ...(open ? endless : [1, 0, 0, 0, 0, 0, all.length >> 8, all.length & 255]), ...all, ...(where && !open ? text(PLACE) : [])])
}
const crc = (b) => { let r = 0; for (const x of b) { r ^= x << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1 } return r >>> 0 }
export const oggSums = (b) => { for (let at = 0, n = 0; at < b.length; n++) { const from = at + 27 + b[at + 26], end = from + b.slice(at + 27, from).reduce((x, y) => x + y, 0), p = b.slice(at, end), is = p[22] + p[23] * 256 + p[24] * 65536 + p[25] * 16777216; p.fill(0, 22, 26); if (crc(p) !== is) return 0; at = end; if (at >= b.length) return n + 1 } return 0 }
export const ogg = ({ where, hide } = {}) => {
  const page = (n, body, of = 7) => { const p = new Uint8Array([...text('OggS'), 0, n ? 0 : 2, ...zeros(8), of, 0, 0, 0, n, 0, 0, 0, 0, 0, 0, 0, Math.floor(body.length / 255) + 1, ...Array(Math.floor(body.length / 255)).fill(255), body.length % 255, ...body]), s = crc(p); p.set([s & 255, (s >>> 8) & 255, (s >>> 16) & 255, s >>> 24], 22); return [...p] }
  const le = (n) => [n & 255, n >> 8, 0, 0], word = (s) => [...le(s.length), ...text(s)], say = where ? PLACE : 'Lavf'
  return new Uint8Array([...page(0, opus), ...(where ? page(0, text(PLACE), 9) : []), ...page(1, [...text('OpusTags'), ...word(say), ...le(where ? 2 : 0), ...(where ? [...word(`LOCATION=${PLACE}`), ...word(`TITLE=${PLACE.repeat(15)}`)] : [])]), ...page(2, voice), ...(hide === 'again' ? [...page(0, opus), ...page(1, [...text('OpusTags'), ...word(PLACE), ...le(0)]), ...page(2, voice)] : [])])
}
/** As Safari and Chrome write it: a piece after another. */
export const m4a = ({ where, also, hide } = {}) => {
  const put = (is) => (hide === is ? text(PLACE) : [])
  const note = (kind) => (where ? [box(kind, text(PLACE))] : []), user = where ? [box('udta', box('\xa9xyz', text(PLACE)))] : []
  const track = (kind) => box('trak', box('tkhd', zeros(12), u32(1), zeros(68)), ...user, ...(hide === 'edits' ? [box('edts', box('elst', zeros(8)), box('elst', zeros(8), text(PLACE)))] : []), box('mdia', box('mdhd', zeros(12), u32(48000), u32(0), zeros(4)), box('hdlr', zeros(8), text(kind), hide === 'maker' ? text(PLACE.slice(0, 12)) : zeros(12), text(where ? PLACE : 'Chrome')), ...(hide === 'second' ? [box('hdlr', zeros(8), text(kind), zeros(12)), box('mdhd', zeros(4), text(PLACE), zeros(2))] : []), box('minf', box('smhd', zeros(8)), box('dinf', box('dref', zeros(4), u32(1), box('url ', [0, 0, 0, 1], put('path')))), box('stbl', box('stsd', zeros(4), u32(1), hide === 'setup' || hide === 'long' ? box('mp4a', zeros(28), box('esds', zeros(4), hide === 'setup' ? [3, 2, 0, 0] : [3, 80], text(hide === 'setup' ? PLACE : PLACE.padEnd(80, '.')))) : box('Opus', zeros(28), box('dOps', hide === 'family' ? [0, 1, ...zeros(8), 1, ...text(PLACE)] : zeros(11)), ...(hide === 'lines' ? [box('chnl', text(PLACE))] : []), ...note('meta')), put('entry')), box('stts', zeros(8), put('table')), box('stco', zeros(8)), box('stsc', zeros(8)), box('stsz', zeros(12))))))
  const piece = (track = 1) => { const make = (n) => box('moof', box('mfhd', zeros(8)), box('traf', box('tfhd', [0, 2, 0, 0], u32(track)), box('tfdt', zeros(8)), box('trun', [0, 0, 2, 1], u32(2), u32(n), u32(voice.length), u32(voice.length)), ...(hide === 'groups' ? [box('sgpd', text(PLACE))] : []), ...note('uuid'))); return [...make(make(0).length + 8), ...box('mdat', voice, track === 1 ? voice : text(PLACE.padEnd(200, '.')), where ? text(PLACE) : [])] }
  return new Uint8Array([...box('ftyp', text('iso5'), zeros(4), hide === 'brand' ? text(PLACE).slice(0, 20) : []), ...box('moov', box('mvhd', zeros(100)), track('soun'), ...(also ? [track(also)] : []), box('mvex', box('trex', zeros(24))), ...user), ...note('free').flat(), ...piece(), ...piece(), ...(hide === 'ghost' ? piece(9) : []), ...note('skip').flat()])
}
/** Two million bytes that are quick to send and were slow to read: so many parts, and so many places that all are in the last of them. */
export const slow = (parts = 4000) => {
  const n = Math.floor((1.99e6 - 8 * parts) / 4), make = (at) => { const table = Buffer.alloc(4 * n); for (let i = 0; i < n; i++) table.writeUInt32BE(at, 4 * i)
    const big = (kind, ...of) => { const b = Buffer.concat(of.map((x) => Buffer.from(x))), h = Buffer.alloc(8); h.writeUInt32BE(b.length + 8); h.write(kind, 4); return Buffer.concat([h, b]) }
    const stbl = big('stbl', box('stsd', zeros(4), u32(1), box('Opus', zeros(28), box('dOps', zeros(11)))), box('stts', zeros(8)), box('stsc', zeros(4), u32(1), u32(1), u32(1), u32(1)), box('stsz', zeros(4), u32(4), u32(1)), big('stco', zeros(4), u32(n), table))
    return Buffer.concat([Buffer.from(box('ftyp', text('isom'), zeros(4))), big('moov', box('mvhd', zeros(100)), big('trak', box('tkhd', zeros(12), u32(1), zeros(68)), big('mdia', box('mdhd', zeros(24)), box('hdlr', zeros(8), text('soun'), zeros(12)), big('minf', box('smhd', zeros(8)), stbl))))]) }
  const many = Buffer.concat(Array(parts).fill(Buffer.from(box('mdat')))), head = make(0).length
  return new Uint8Array(Buffer.concat([make(head + many.length + 8), many, Buffer.from(box('mdat', text('abcd')))]))
}
