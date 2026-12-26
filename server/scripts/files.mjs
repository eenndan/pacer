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
