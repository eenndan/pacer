// A picture without what a camera wrote into it: where, when and with what it was taken, a small copy of itself, whatever hangs behind its end. Kept is what
// decoding needs: tables, frame, scans, and the one segment that says how the colours are meant. Null: it is none that can be read whole.
const RST = (m: number): boolean => m >= 0xd0 && m <= 0xd7
const says = (b: Uint8Array, i: number, s: string): boolean => [...s].every((ch, k) => b[i + k] === ch.charCodeAt(0))
export function cleanJpeg(b: Uint8Array): Uint8Array | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null
  const parts: Uint8Array[] = [b.subarray(0, 2)]
  let i = 2, scans = 0
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) return null
    const kind = b[i + 1]!
    if (kind === 0xff) { i++; continue }
    if (kind === 0xd9) {
      if (!scans) return null
      parts.push(b.subarray(i, i + 2))
      const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
      let at = 0
      for (const p of parts) { out.set(p, at); at += p.length }
      return out
    }
    const size = b[i + 2]! * 256 + b[i + 3]!, end = i + 2 + size
    if (kind < 0xc0 || kind === 0xc8 || RST(kind) || kind === 0xd8 || !(size >= 2) || end > b.length) return null
    if (kind === 0xe0) { if (size >= 16 && says(b, i + 4, 'JFIF\0')) parts.push(Uint8Array.from([0xff, 0xe0, 0, 16, ...b.subarray(i + 4, i + 16), 0, 0])) }   // without its small copy
    else if (kind === 0xee) { if (size === 14 && says(b, i + 4, 'Adobe')) parts.push(b.subarray(i, end)) }
    else if (kind < 0xe0) parts.push(b.subarray(i, end))
    i = end
    if (kind !== 0xda) continue
    scans++
    const from = i
    while (i + 1 < b.length && !(b[i] === 0xff && b[i + 1] !== 0 && !RST(b[i + 1]!) && b[i + 1] !== 0xff)) i++
    parts.push(b.subarray(from, i))
  }
  return null
}
