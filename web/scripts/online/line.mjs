// A slow line in front of a local server (SRV-92), for walks: everything a browser asks goes over it, its service worker's and its films' too, which Chrome's own
// slowing (Network.emulateNetworkConditions, one page at a time) leaves out. The rate is shared by all connections in turn; each byte comes `ms / 2` late.
import { connect, createServer } from 'node:net'

const PIECE = 1460, FULL = 64 * 1024
/** One way of the line: pieces of every connection in turn, at `bps` bits a second, and out at the far end in the order they went in. */
class Way {
  constructor(bps, lateMs, line) { Object.assign(this, { bps, lateMs, line, all: new Set(), way: [], free: 0, timer: 0, out: 0, bytes: 0 }) }
  add(from, to) {
    const q = { from, to, parts: [], size: 0, ended: false }
    this.all.add(q)
    from.on('data', (b) => { q.parts.push(b); q.size += b.length; if (q.size > FULL) from.pause(); this.run() })
    from.on('end', () => { q.ended = true; this.run() })
    const gone = () => { this.all.delete(q); q.parts = []; q.size = 0; from.destroy(); to.destroy() }
    from.on('error', gone); to.on('error', gone); to.on('close', gone)
    from.on('close', () => { if (!q.ended) gone() })
  }
  send(due, f) { this.way.push([due, f]); this.arrive() }
  arrive() {
    clearTimeout(this.out)
    if (this.line.dead) return
    while (this.way.length && this.way[0][0] <= performance.now() + 1) this.way.shift()[1]()
    if (this.way.length) this.out = setTimeout(() => this.arrive(), this.way[0][0] - performance.now())
  }
  run() {
    if (this.timer || this.line.dead) return
    const now = performance.now(), late = this.line.open ? 0 : this.lateMs
    // Timers are coarse: up to 10 ms' worth goes at once, and what a timer was late is made good.
    this.free = Math.max(this.free, now - 20)
    for (const q of [...this.all]) if (!q.size && q.ended) { this.all.delete(q); this.send(this.free + late, () => q.to.end()) }
    while (this.free < now + 10) {
      const q = [...this.all].find((x) => x.size)
      if (!q) return
      this.all.delete(q); this.all.add(q)   // last in the turn
      const head = q.parts[0], piece = head.subarray(0, PIECE)
      if (head.length > PIECE) q.parts[0] = head.subarray(PIECE); else q.parts.shift()
      q.size -= piece.length
      if (q.size < FULL / 2 && q.from.isPaused()) q.from.resume()
      this.bytes += piece.length
      if (!this.line.open) this.free += (piece.length * 8000) / this.bps
      this.send(this.free + late, () => { if (!q.to.destroyed) q.to.write(piece) })
      if (this.line.open && performance.now() > now + 5) break
    }
    this.timer = setTimeout(() => { this.timer = 0; this.run() }, this.line.open ? 0 : this.free - performance.now() - 5)
  }
}
/** `into`: answers the server's end itself, in this process (front.mjs), in place of a socket to it. `open`: as quick as the machine, for what is not measured. `drop(ms)`: nothing comes through and nobody is told, as in a tunnel; then it all goes on. `cut`: whatever is open breaks off as well. */
export async function line(target, { down = 1.6e6, up = 0.75e6, ms = 150, into } = {}) {
  const to = new URL(target), socks = new Set()
  const l = {
    open: false, dead: false, cuts: false, url: '',
    async drop(forMs, cut = false) {
      l.dead = true; l.cuts = cut
      if (cut) for (const s of socks) s.destroy()
      await new Promise((ok) => setTimeout(ok, forMs))
      l.dead = l.cuts = false
      for (const w of [l.down, l.up]) { w.arrive(); w.run() }
    },
    close() { for (const s of socks) s.destroy(); server.close() },
  }
  l.down = new Way(down, ms / 2, l); l.up = new Way(up, ms / 2, l)
  const server = createServer({ allowHalfOpen: true }, (a) => {
    if (l.cuts) return a.destroy()
    const b = into ? into() : connect({ port: Number(to.port), host: to.hostname, allowHalfOpen: true })
    for (const s of [a, b]) { s.setNoDelay?.(true); socks.add(s); s.on('close', () => socks.delete(s)) }
    l.up.add(a, b); l.down.add(b, a)
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  l.url = `http://localhost:${server.address().port}/`
  return l
}
