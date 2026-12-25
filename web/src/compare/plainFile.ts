// What a plain video file says of itself (WEB-286): when each of its frames begins, whatever its frame rate does, and in words why it cannot be played.
import { child, children, readMoov, refusalOf } from '../demux/mp4'
import { codecName } from '../video/probe'

/** `starts`: each picture's beginning on the <video>'s clock, s; null: the file does not say (WebM, a fragmented MP4). */
export interface Frames { starts: Float64Array; uneven: boolean; codec: string }

/** Read from the index of an MP4 or MOV: no picture is decoded for it. */
export async function framesOf(file: Blob): Promise<Frames | null> {
  try {
    const dv = await readMoov(file), root = { type: 'moov', start: 8, end: dv.byteLength }, mvhd = child(dv, root, 'mvhd')
    const movie = mvhd ? dv.getUint32(mvhd.start + (dv.getUint8(mvhd.start) === 1 ? 20 : 12)) : 0
    for (const trak of children(dv, root.start, root.end)) {
      const mdia = trak.type === 'trak' ? child(dv, trak, 'mdia') : null, hdlr = child(dv, mdia, 'hdlr'), mdhd = child(dv, mdia, 'mdhd')
      if (!hdlr || !mdhd || dv.getUint32(hdlr.start + 8) !== 0x76696465 /* vide */) continue
      const scale = dv.getUint32(mdhd.start + (dv.getUint8(mdhd.start) === 1 ? 20 : 12)), stbl = child(dv, child(dv, mdia, 'minf'), 'stbl'), stts = child(dv, stbl, 'stts'), ctts = child(dv, stbl, 'ctts'), stsd = child(dv, stbl, 'stsd')
      const codec = stsd ? String.fromCharCode(...new Uint8Array(dv.buffer, dv.byteOffset + stsd.start + 12, 4)) : ''
      const none = { starts: new Float64Array(0), uneven: false, codec }
      if (!stts || !scale) return none
      const runs = (b: { start: number; end: number }) => Math.min(dv.getUint32(b.start + 4), Math.floor((b.end - b.start - 8) / 8))
      let n = 0
      for (let i = 0; i < runs(stts); i++) n += dv.getUint32(stts.start + 8 + 8 * i)
      if (!n || n > 5e6) return none
      const at = new Float64Array(n)
      for (let i = 0, k = 0, t = 0; i < runs(stts); i++) for (let c = dv.getUint32(stts.start + 8 + 8 * i), d = dv.getUint32(stts.start + 12 + 8 * i); c > 0; c--) { at[k++] = t; t += d }
      if (ctts) for (let i = 0, k = 0; i < runs(ctts); i++) for (let c = dv.getUint32(ctts.start + 8 + 8 * i), d = dv.getInt32(ctts.start + 12 + 8 * i); c > 0 && k < n; c--) at[k++]! += d
      // The edit list: what is blank before the first picture, and what of the track is left out at its beginning.
      const elst = child(dv, child(dv, trak, 'edts'), 'elst')
      let blank = 0, from = 0
      if (elst) {
        const wide = dv.getUint8(elst.start) === 1, size = wide ? 20 : 12, count = Math.min(dv.getUint32(elst.start + 4), Math.floor((elst.end - elst.start - 8) / size))
        for (let i = 0, o = elst.start + 8; i < count; i++, o += size) {
          const len = wide ? Number(dv.getBigUint64(o)) : dv.getUint32(o), media = wide ? Number(dv.getBigInt64(o + 8)) : dv.getInt32(o + 4)
          if (media >= 0) { from = media; break }
          if (movie) blank += len / movie
        }
      }
      const all = at.map((t) => (t - from) / scale + blank).sort(), starts = all.filter((t, i) => t > -1e-6 && (!i || t > all[i - 1]!)).map((t) => Math.max(0, t))
      let least = Infinity, most = 0
      for (let i = 1; i < starts.length; i++) { const d = starts[i]! - starts[i - 1]!; least = Math.min(least, d); most = Math.max(most, d) }
      return { starts, uneven: most > 1.5 * least, codec }
    }
  } catch { /* no MP4, or one whose index cannot be read: the <video> may play it all the same */ }
  return null
}

/** The copy ends before the file does. */
export const cutShort = async (file: File): Promise<boolean> => (await refusalOf(file)) === 'incomplete'
/** The <video> gave up on it; `began`: it had shown some of it. */
export async function whyNoPicture(file: File, began = false): Promise<string> {
  const why = await refusalOf(file)
  if (why === 'gone') return 'The file isn’t there any more. Choose it again.'
  if (why === 'no_permission') return 'The browser may not read this file. Choose it again.'
  if (why === 'incomplete') return 'The end of this file is missing: it wasn’t copied in full. Copy it from the camera again.'
  if (began) return 'A part of this file can’t be played. Copy it from the camera again.'
  const codec = (await framesOf(file))?.codec
  return codec ? `This browser can’t show ${codecName(codec)} video. Another browser may, or save it as H.264 MP4 first.` : 'This browser can’t play this file as a video. An MP4 with H.264 works everywhere.'
}
