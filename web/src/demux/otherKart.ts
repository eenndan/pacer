// For the checks and walks alone (SRV-103): a made-up recording as another kart's camera would have it, started `lateS` later and `away` degrees further north: every GPS9 row written over.
/** `b` is changed, and given back. */
export function otherKart(b: Uint8Array<ArrayBuffer>, lateS: number, away: number): Uint8Array<ArrayBuffer> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  for (let p = 0; p + 8 < b.length; p++) {
    // GPS9, '?', rows of 32 bytes: latitude, longitude, height, two speeds, the day, ms of it, DOP and fix
    if (b[p] !== 0x47 || b[p + 1] !== 0x50 || b[p + 2] !== 0x53 || b[p + 3] !== 0x39 || b[p + 4] !== 0x3f || b[p + 5] !== 32) continue
    for (let k = 0, at = p + 8; k < v.getUint16(p + 6); k++, at += 32) { v.setInt32(at, v.getInt32(at) + Math.round(away * 1e7)); v.setInt32(at + 24, v.getInt32(at + 24) + lateS * 1000) }
  }
  return b
}
