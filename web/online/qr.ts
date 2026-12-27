// A square code for an address (ISO/IEC 18004): bytes, correction M (15 % may be dirty or in the glare), versions 1 to 10, some 210 letters. Whoever stands beside one at the
// track points their camera at it (SRV-101): a link had to go by another app, to a number one had to ask for first.
/** By version: correction bytes a block, and the blocks as [how many, data bytes]. */
const M: [number, [number, number][]][] = [[10, [[1, 16]]], [16, [[1, 28]]], [26, [[1, 44]]], [18, [[2, 32]]], [24, [[2, 43]]], [16, [[4, 27]]], [18, [[4, 31]]], [22, [[2, 38], [2, 39]]], [22, [[3, 36], [2, 37]]], [26, [[4, 43], [1, 44]]]]
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]]
const times = (a: number, b: number): number => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((b >>> i) & 1) * a } return z }
/** The correction of a block: what is left of it, divided by the generator of that degree. */
function rest(data: readonly number[], n: number): number[] {
  const g: number[] = [...Array(n - 1).fill(0), 1]
  for (let i = 0, root = 1; i < n; i++, root = times(root, 2)) for (let j = 0; j < n; j++) g[j] = times(g[j]!, root) ^ (g[j + 1] ?? 0)
  const r: number[] = Array(n).fill(0)
  for (const b of data) { const f = b ^ r.shift()!; r.push(0); g.forEach((x, i) => { r[i]! ^= times(x, f) }) }
  return r
}
const MASKS: ((x: number, y: number) => boolean)[] = [(x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0]
/** How hard it is to read: long runs, squares, what looks like a corner, and more of one colour. */
function badness(m: readonly (readonly boolean[])[]): number {
  const n = m.length, lines = [...m.map((r) => [...r]), ...m.map((_, x) => m.map((r) => r[x]!))]
  let bad = 0, dark = 0
  for (const l of lines) {
    for (let i = 0, run = 1; i < n; i++, run++) if (l[i + 1] !== l[i]) { if (run >= 5) bad += run - 2; run = 0 }
    const s = l.map(Number).join('')
    for (const p of ['10111010000', '00001011101']) for (let i = s.indexOf(p); i >= 0; i = s.indexOf(p, i + 1)) bad += 40
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (m[y]![x]) dark++; if (x && y && m[y]![x] === m[y - 1]![x] && m[y]![x] === m[y]![x - 1] && m[y]![x] === m[y - 1]![x - 1]) bad += 3 }
  return bad + 10 * Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n))
}
/** Rows of dark (true) and light; null: too long for one that a phone reads at arm's length. */
export function qr(text: string): boolean[][] | null {
  const bytes = [...new TextEncoder().encode(text)], room = (v: number): number => M[v - 1]![1].reduce((a, [n, d]) => a + n * d, 0), v = M.findIndex((_, i) => room(i + 1) * 8 >= 4 + (i < 9 ? 8 : 16) + bytes.length * 8) + 1
  if (!v) return null
  const bits: number[] = [], put = (x: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((x >>> i) & 1) }, cap = room(v)
  put(4, 4); put(bytes.length, v < 10 ? 8 : 16); for (const b of bytes) put(b, 8)
  put(0, Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits.push(0)
  const data = Array.from({ length: bits.length / 8 }, (_, i) => parseInt(bits.slice(8 * i, 8 * i + 8).join(''), 2))
  for (let pad = 0xec; data.length < cap; pad ^= 0xfd) data.push(pad)
  const [ec, shape] = M[v - 1]!, blocks: number[][] = []
  for (const [k, d] of shape) for (let i = 0; i < k; i++) blocks.push(data.splice(0, d))
  const fix = blocks.map((b) => rest(b, ec)), all: number[] = []
  for (let i = 0; i < Math.max(...blocks.map((b) => b.length)); i++) for (const b of blocks) if (i < b.length) all.push(b[i]!)
  for (let i = 0; i < ec; i++) for (const f of fix) all.push(f[i]!)

  const n = 17 + 4 * v, m: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false)), held = m.map((r) => [...r]), set = (x: number, y: number, on: boolean) => { m[y]![x] = on; held[y]![x] = true }
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0) }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]] as const) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy)); if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4) }
  const at = ALIGN[v - 1]!, last = at.length - 1
  at.forEach((cx, i) => at.forEach((cy, j) => { if ((i || j) && !(i === last && !j) && !(!i && j === last) || (i && j)) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1) }))
  const form = (mask: number) => {
    let r = mask   // M is 00
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537)
    const f = ((mask << 10) | r) ^ 0x5412, b = (i: number) => ((f >>> i) & 1) === 1
    for (let i = 0; i < 6; i++) set(8, i, b(i))
    set(8, 7, b(6)); set(8, 8, b(7)); set(7, 8, b(8))
    for (let i = 9; i < 15; i++) set(14 - i, 8, b(i))
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, b(i))
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, b(i))
    set(8, n - 8, true)
  }
  form(0)
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const f = (v << 12) | r; for (let i = 0; i < 18; i++) { const on = ((f >>> i) & 1) === 1, a = n - 11 + (i % 3), b = Math.floor(i / 3); set(a, b, on); set(b, a, on) } }
  let i = 0
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) { const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - k : k; if (!held[y]![x] && i < all.length * 8) { m[y]![x] = ((all[i >>> 3]! >>> (7 - (i & 7))) & 1) === 1; i++ } }
  }
  const plain = m.map((r) => [...r])
  let best: boolean[][] | null = null, least = Infinity
  MASKS.forEach((mask, k) => {
    plain.forEach((r, y) => r.forEach((on, x) => { m[y]![x] = held[y]![x] ? m[y]![x]! : on !== mask(x, y) }))
    form(k)
    const bad = badness(m)
    if (bad < least) { least = bad; best = m.map((r) => [...r]) }
  })
  return best
}
