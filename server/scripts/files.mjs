// Files as the pages send them, made here: for trying what the server does with a film and a picture.
const u32 = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255], box = (kind, ...parts) => { const b = parts.flat(); return [...u32(b.length + 8), ...[...kind].map((ch) => ch.charCodeAt(0)), ...b] }, zeros = (n) => Array(n).fill(0)
const text = (s) => [...s].map((ch) => ch.charCodeAt(0)), PLACE = '+55.7558+037.6173/'
export const holds = (b, s = PLACE) => Buffer.from(b).includes(s)
/** The smallest file that says it is a film: no picture in it, but an index as an encoder writes it. `also`: a track more. `where`: with the place in every corner a camera or an editor writes it to. `s`: how long it says it is. */
export const mp4 = ({ w = 640, h = 360, s, codec = 'avc1', also, first = true, where } = {}) => {
  const ms = Math.round(s * 1000), say = (kind) => (where ? [box(kind, text(PLACE))] : []), user = () => (where ? [box('udta', box('\xa9xyz', [0, 18, 0x15, 0xc7], text(PLACE)), box('loci', zeros(6), text(PLACE)))] : [])
  const track = (kind, entry, at) => box('trak', box('tkhd', zeros(40), u32(65536), zeros(12), u32(65536), zeros(12), u32(1 << 30), u32(w << 16), u32(h << 16)), ...user(), box('mdia', box('mdhd', zeros(12), u32(1000), u32(ms), zeros(4)), box('hdlr', zeros(8), text(kind), zeros(13)), box('minf', box('stbl', box('stsd', zeros(4), u32(1), entry),
    box('stsc', zeros(4), u32(1), u32(1), u32(1), u32(1)), box('stsz', zeros(8), u32(1), u32(1000)), box('stco', zeros(4), u32(1), u32(at))))))
  const moov = (at) => box('moov', box('mvhd', zeros(12), u32(1000), u32(ms), zeros(80)), track('vide', box(codec, zeros(24), [w >> 8, w & 255, h >> 8, h & 255], zeros(14), where ? [...text(PLACE), ...zeros(32 - PLACE.length)] : zeros(32), zeros(4), ...say('meta')), at), ...(also ? [track(also, box('mp4a', zeros(28), ...say('meta')), at + 1000)] : []), ...user(), ...say('meta'))
  const film = box('mdat', Array(1000).fill(7), Array(1000).fill(also ? 8 : 0), where ? text(PLACE) : [], zeros(1000)), head = box('ftyp', text('isom'), zeros(4)), rest = [...say('uuid'), ...say('free')].flat()
  return new Uint8Array(first ? [...head, ...moov(head.length + moov(0).length + 8), ...film, ...rest] : [...head, ...film, ...moov(head.length + 8), ...rest])
}
/** As a phone writes one: `where`: with the place, a word, and something behind its end. */
export const jpeg = (w = 640, h = 360, where = false) => { const seg = (kind, ...b) => { const d = b.flat(); return [0xff, kind, (d.length + 2) >> 8, (d.length + 2) & 255, ...d] }
  return new Uint8Array([0xff, 0xd8, ...(where ? [...seg(0xe1, text('Exif\0\0MM'), text(PLACE)), ...seg(0xed, text(PLACE)), ...seg(0xfe, text(PLACE))] : []), ...seg(0xdb, zeros(65)), ...seg(0xc0, [8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0]), ...seg(0xda, [1, 1, 0, 0, 63, 0]), ...Array(300).fill(5), 0xff, 0, 0xff, 0xd9, ...(where ? text(PLACE) : [])]) }
// ---- a voice, in each of the three ways a browser packs one: a second of silence in fifty pieces. `where`: with the place in every corner something writes it to.
const el = (id, ...parts) => { const b = parts.flat(), n = b.length; return [...id.match(/../g).map((x) => parseInt(x, 16)), ...(n < 127 ? [0x80 | n] : [0x40 | (n >> 8), n & 255]), ...b] }
const HEAD = [...text('OpusHead'), 1, 1, 0x38, 1, 0x80, 0xbb, 0, 0, 0, 0, 0], QUIET = [0xf8, 0xff, 0xfe], PIECES = 50
/** `other`: a second track, of something else. `size`: made as long as that, by nothing. `code`: how it says it is packed. */
export const webm = ({ where, other, size, code = 'A_OPUS', kind = 2, head = HEAD } = {}) => {
  const say = (id) => (where ? el(id, text(PLACE)) : []), tag = where ? el('1254c367', el('7373', el('63c0'), el('67c8', el('45a3', text('LOCATION')), el('4487', text(PLACE))))) : []
  const track = (n, k, ...more) => el('ae', el('d7', [n]), el('73c5', where ? text(PLACE).slice(0, 8) : [n]), say('536e'), el('83', [k]), el('86', text(k === 2 ? code : 'S_TEXT/UTF8')), ...more), block = (n, at, b) => el('a3', [0x80 | n], [at >> 8, at & 255], 0x80, b)
  const out = [...el('1a45dfa3', el('4286', [1]), el('42f7', [1]), el('42f2', [4]), el('42f3', [8]), el('4282', text('webm')), el('4287', [4]), el('4285', [2])), ...el('18538067', el('1549a966', el('2ad7b1', [0x0f, 0x42, 0x40]), say('7ba9'), say('4461'), el('4d80', text(where ? PLACE : 'maker')), el('5741', text(where ? PLACE : 'maker'))),
    el('1654ae6b', track(1, kind, el('63a2', head), el('e1', el('9f', [1]), el('b5', [0x47, 0x3b, 0x80, 0])), say('55d0')), ...(other ? [track(2, 0x11)] : [])), tag,
    el('1f43b675', el('e7', [0]), ...Array.from({ length: PIECES }, (_, i) => [...block(1, i * 20, QUIET), ...(where && i === 9 ? [...block(2, 200, text(PLACE)), ...el('ec', text(PLACE))] : [])]))), ...(where ? text(PLACE) : [])]
  return new Uint8Array(size ? [...out, ...zeros(size - out.length)] : out)
}
const CRC = Array.from({ length: 256 }, (_, i) => { let r = i << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; return r >>> 0 })
export const oggSum = (b) => b.reduce((r, x) => ((r << 8) ^ CRC[((r >>> 24) ^ x) & 255]) >>> 0, 0)
/** `late`: what is said of it a second time, further on. */
export const ogg = ({ where, other, late } = {}) => {
  const page = (flags, n, at, packets, serial = 77) => { const sizes = packets.flatMap((p) => [...Array(Math.floor(p.length / 255)).fill(255), p.length % 255]), b = [...text('OggS'), 0, flags, at & 255, at >> 8, 0, 0, 0, 0, 0, 0, ...u32(serial), n, 0, 0, 0, 0, 0, 0, 0, sizes.length, ...sizes, ...packets.flat()]; b.splice(22, 4, ...u32(oggSum(b)).reverse()); return b }
  const le = (n) => u32(n).reverse(), said = `LOCATION=${PLACE}${' '.repeat(600)}`
  return new Uint8Array([...page(2, 0, 0, [HEAD]), ...page(0, 1, 0, [[...text('OpusTags'), ...le(5), ...text('maker'), ...(where ? [...le(1), ...le(said.length), ...text(said)] : le(0))]]), ...(other ? page(2, 0, 0, [HEAD], 78) : []), ...page(4, 2, PIECES * 960, [...Array(PIECES).fill(QUIET), ...(late ? [[...text('OpusTags'), ...le(5), ...text('maker'), ...le(0)]] : [])]), ...(where ? text(PLACE) : [])])
}
/** As `mp4`, without its picture. `twice`: and with a second way it is packed. */
export const m4a = ({ where, other, twice } = {}) => {
  const say = (kind) => (where ? [box(kind, text(PLACE))] : []), film = Array(PIECES).fill(QUIET).flat()
  const track = (kind, entry, at) => box('trak', box('tkhd', zeros(12), u32(1), zeros(68)), box('mdia', box('mdhd', zeros(12), u32(48000), u32(48000), where ? text('!!') : [0x55, 0xc4], zeros(2)), box('hdlr', zeros(8), text(kind), where ? text(PLACE.slice(0, 12)) : zeros(12), text(where ? PLACE : ''), 0), box('minf', box('smhd', zeros(8)), box('dinf', box('dref', zeros(4), u32(1), box('url ', zeros(3), 1, where ? text(PLACE) : []))),
    box('stbl', box('stsd', zeros(4), u32(twice ? 2 : 1), entry, twice ? box('note', text(PLACE)) : []), box('stts', zeros(4), u32(1), u32(PIECES), u32(960), where ? text(PLACE) : []), ...say('sgpd'), box('stsc', zeros(4), u32(1), u32(1), u32(PIECES), u32(1)), box('stsz', zeros(4), u32(3), u32(PIECES)), box('stco', zeros(4), u32(1), u32(at))))))
  const moov = (at) => box('moov', box('mvhd', zeros(12), u32(48000), u32(48000), zeros(80)), track('soun', box('Opus', zeros(6), [0, 1], zeros(8), [0, 1, 0, 16], zeros(4), u32(48000 * 65536), box('dOps', [0, 1, 1, 0x38], u32(48000), zeros(3)), ...say('meta')), at), ...(other ? [track('meta', box('gpmd', zeros(8)), at)] : []), ...say('udta'))
  const head = box('ftyp', text('isom'), zeros(4), text('mp41'), where ? text(PLACE.slice(0, 16)) : [])
  return new Uint8Array([...head, ...moov(head.length + moov(0).length + 8), ...box('mdat', film, where ? text(PLACE) : []), ...say('uuid')])
}
